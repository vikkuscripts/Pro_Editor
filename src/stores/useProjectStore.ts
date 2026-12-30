import { create } from 'zustand';
import {
  createDefaultProject,
  type MediaAsset,
  type ProjectDocument,
  type ProjectSettings,
  type TimelineClip,
  type TimelineMarker,
  type Track,
  type TrackType,
} from '@shared/project';
import type { RecentProjectEntry } from '@shared/ipc';
import {
  buildClipFromAsset,
  findCompatibleTrack,
  getAssetDurationFrames,
  getSequenceSpanFrames,
  isClipCompatibleWithTrack,
  removeClipsFromTracks,
  resolveNonOverlappingStart,
  splitClipAtFrame,
  trimClipLeftEdge,
  trimClipRightEdge,
} from '@/engine/timeline/clipOperations';
import { CommandHistory, type HistoryCommand } from '@/engine/timeline/commandHistory';
import { clampFrame } from '@/utils/timecode';

interface ProjectStoreState {
  project: ProjectDocument;
  recentProjects: RecentProjectEntry[];
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  playheadFrame: number;
  isPlaying: boolean;
  timelineDurationFrames: number;
  selectedAssetId: string | null;
  selectedTrackId: string | null;
  selectedClipIds: string[];
  clipboardClips: TimelineClip[];

  executeCommand: (command: HistoryCommand<ProjectDocument>) => void;
  undo: () => string | null;
  redo: () => string | null;

  // Media management (Milestone 2)
  addAssets: (assets: MediaAsset[]) => void;
  updateAssetThumbnail: (assetId: string, thumbnailPath: string) => void;
  replaceAsset: (assetId: string, updated: MediaAsset) => void;
  removeAsset: (assetId: string) => void;
  selectAsset: (assetId: string | null) => void;

  // Project persistence (Milestone 2)
  setLoadedProject: (project: ProjectDocument) => void;
  markProjectSaved: (filePath: string, updatedAt: string) => void;
  setRecentProjects: (recent: RecentProjectEntry[]) => void;
  renameProject: (name: string) => void;
  updateProjectSettings: (patch: Partial<ProjectSettings>) => void;
  resetProject: (name?: string) => void;

  // Track operations
  addTrack: (type: TrackType) => void;
  removeTrack: (trackId: string) => void;
  renameTrack: (trackId: string, name: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackSolo: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;
  toggleTrackVisibility: (trackId: string) => void;

  // Clip operations (Milestone 3)
  addAssetToTimeline: (assetId: string, targetTrackId?: string, startFrame?: number) => TimelineClip | null;
  selectClips: (clipIds: string[], append?: boolean) => void;
  moveClip: (clipId: string, targetTrackId: string, newStartFrame: number) => void;
  trimClipLeft: (clipId: string, targetStartFrame: number) => void;
  trimClipRight: (clipId: string, targetEndFrame: number) => void;
  splitClip: (clipId: string, atFrame: number) => void;
  splitAtPlayhead: () => number;
  deleteSelectedClips: (ripple?: boolean) => void;
  duplicateSelectedClips: () => void;
  copySelectedClips: () => void;
  pasteClipsAtPlayhead: () => void;
  detachOrUnlinkClips: (clipIds: string[]) => void;
  updateClipProperties: (clipId: string, patch: Partial<TimelineClip>, label?: string) => void;

  // Markers & Transport
  addMarker: (frame?: number, label?: string) => void;
  removeMarker: (markerId: string) => void;
  setPlayheadFrame: (frame: number) => void;
  stepFrames: (delta: number) => void;
  setPlaying: (playing: boolean) => void;
  goToStart: () => void;
  goToEnd: () => void;
  selectTrack: (trackId: string | null) => void;
}

let history = new CommandHistory<ProjectDocument>(100);

function getHistoryState() {
  return {
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.undoLabel,
    redoLabel: history.redoLabel,
  };
}

function getNextTrackName(tracks: Track[], type: TrackType): string {
  const prefix =
    type === 'video' ? 'V' : type === 'audio' ? 'A' : type === 'text' ? 'T' : 'ADJ';
  const count = tracks.filter((t) => t.type === type).length;
  return `${prefix}${count + 1}`;
}

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  project: createDefaultProject('Untitled Sequence'),
  recentProjects: [],
  isDirty: false,
  canUndo: false,
  canRedo: false,
  undoLabel: null,
  redoLabel: null,
  playheadFrame: 0,
  isPlaying: false,
  timelineDurationFrames: 30 * 60,
  selectedAssetId: null,
  selectedTrackId: 'track_v1',
  selectedClipIds: [],
  clipboardClips: [],

  executeCommand: (command) => {
    const current = get().project;
    const next = history.execute(command, current);
    set({
      project: { ...next, updatedAt: new Date().toISOString() },
      isDirty: true,
      timelineDurationFrames: getSequenceSpanFrames(next.tracks),
      ...getHistoryState(),
    });
  },

  undo: () => {
    const { state, label } = history.undo(get().project);
    if (!label) return null;
    set({
      project: state,
      isDirty: true,
      timelineDurationFrames: getSequenceSpanFrames(state.tracks),
      ...getHistoryState(),
    });
    return label;
  },

  redo: () => {
    const { state, label } = history.redo(get().project);
    if (!label) return null;
    set({
      project: state,
      isDirty: true,
      timelineDurationFrames: getSequenceSpanFrames(state.tracks),
      ...getHistoryState(),
    });
    return label;
  },

  addAssets: (incoming) => {
    if (incoming.length === 0) return;
    const currentAssets = get().project.assets;
    const existingByPath = new Map(currentAssets.map((a) => [a.filePath.toLowerCase(), a]));
    const added: MediaAsset[] = [];

    for (const asset of incoming) {
      if (!existingByPath.has(asset.filePath.toLowerCase())) {
        added.push(asset);
        existingByPath.set(asset.filePath.toLowerCase(), asset);
      }
    }

    if (added.length === 0) return;

    get().executeCommand({
      label: `Import ${added.length} media item(s)`,
      execute: (doc) => ({
        ...doc,
        assets: [...doc.assets, ...added],
      }),
      undo: (doc) => {
        const addedIds = new Set(added.map((a) => a.id));
        return {
          ...doc,
          assets: doc.assets.filter((a) => !addedIds.has(a.id)),
        };
      },
    });

    if (!get().selectedAssetId && added[0]) {
      set({ selectedAssetId: added[0].id });
    }
  },

  updateAssetThumbnail: (assetId, thumbnailPath) => {
    set((state) => ({
      project: {
        ...state.project,
        assets: state.project.assets.map((a) =>
          a.id === assetId ? { ...a, thumbnailPath } : a,
        ),
      },
    }));
  },

  replaceAsset: (assetId, updated) => {
    set((state) => ({
      project: {
        ...state.project,
        assets: state.project.assets.map((a) => (a.id === assetId ? { ...updated, id: assetId } : a)),
      },
      isDirty: true,
    }));
  },

  removeAsset: (assetId) => {
    const existing = get().project.assets.find((a) => a.id === assetId);
    if (!existing) return;
    const snapshotAssets = get().project.assets;
    const snapshotTracks = get().project.tracks;

    get().executeCommand({
      label: `Remove asset ${existing.fileName}`,
      execute: (doc) => ({
        ...doc,
        assets: doc.assets.filter((a) => a.id !== assetId),
        tracks: doc.tracks.map((t) => ({
          ...t,
          clips: t.clips.filter((c) => c.assetId !== assetId),
        })),
      }),
      undo: (doc) => ({
        ...doc,
        assets: snapshotAssets,
        tracks: snapshotTracks,
      }),
    });

    if (get().selectedAssetId === assetId) {
      set({ selectedAssetId: null });
    }
  },

  selectAsset: (selectedAssetId) => set({ selectedAssetId }),

  setLoadedProject: (loaded) => {
    history = new CommandHistory<ProjectDocument>(100);
    set({
      project: loaded,
      isDirty: false,
      playheadFrame: 0,
      isPlaying: false,
      timelineDurationFrames: getSequenceSpanFrames(loaded.tracks),
      selectedAssetId: loaded.assets[0]?.id ?? null,
      selectedTrackId: loaded.tracks[0]?.id ?? null,
      selectedClipIds: [],
      ...getHistoryState(),
    });
  },

  markProjectSaved: (filePath, updatedAt) => {
    set((state) => ({
      project: { ...state.project, filePath, updatedAt },
      isDirty: false,
    }));
  },

  setRecentProjects: (recentProjects) => set({ recentProjects }),

  addTrack: (type) => {
    const newId = `track_${type}_${Date.now().toString(36)}`;
    const prevTracks = get().project.tracks;
    const newTrack: Track = {
      id: newId,
      name: getNextTrackName(prevTracks, type),
      type,
      index: prevTracks.filter((t) => t.type === type).length,
      muted: false,
      solo: false,
      locked: false,
      visible: true,
      volumeDb: 0,
      pan: 0,
      clips: [],
    };

    get().executeCommand({
      label: `Add ${type} track ${newTrack.name}`,
      execute: (doc) => {
        const videoLike = doc.tracks.filter((t) => t.type !== 'audio');
        const audioLike = doc.tracks.filter((t) => t.type === 'audio');
        const nextTracks =
          type === 'audio' ? [...videoLike, ...audioLike, newTrack] : [newTrack, ...videoLike, ...audioLike];
        return { ...doc, tracks: nextTracks };
      },
      undo: (doc) => ({
        ...doc,
        tracks: doc.tracks.filter((t) => t.id !== newId),
      }),
    });
  },

  removeTrack: (trackId) => {
    const target = get().project.tracks.find((t) => t.id === trackId);
    if (!target) return;
    const snapshotTracks = get().project.tracks;

    get().executeCommand({
      label: `Remove track ${target.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.filter((t) => t.id !== trackId),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: snapshotTracks,
      }),
    });

    if (get().selectedTrackId === trackId) {
      set({ selectedTrackId: null });
    }
  },

  renameTrack: (trackId, name) => {
    const trimmed = name.trim().slice(0, 24);
    const currentTrack = get().project.tracks.find((t) => t.id === trackId);
    if (!currentTrack || !trimmed || currentTrack.name === trimmed) return;
    const oldName = currentTrack.name;

    get().executeCommand({
      label: `Rename track ${oldName}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, name: trimmed } : t)),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, name: oldName } : t)),
      }),
    });
  },

  toggleTrackMute: (trackId) => {
    const track = get().project.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const nextMuted = !track.muted;
    get().executeCommand({
      label: `${nextMuted ? 'Mute' : 'Unmute'} ${track.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, muted: nextMuted } : t)),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, muted: !nextMuted } : t)),
      }),
    });
  },

  toggleTrackSolo: (trackId) => {
    const track = get().project.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const nextSolo = !track.solo;
    get().executeCommand({
      label: `${nextSolo ? 'Solo' : 'Unsolo'} ${track.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, solo: nextSolo } : t)),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, solo: !nextSolo } : t)),
      }),
    });
  },

  toggleTrackLock: (trackId) => {
    const track = get().project.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const nextLocked = !track.locked;
    get().executeCommand({
      label: `${nextLocked ? 'Lock' : 'Unlock'} ${track.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, locked: nextLocked } : t)),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, locked: !nextLocked } : t)),
      }),
    });
  },

  toggleTrackVisibility: (trackId) => {
    const track = get().project.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const nextVisible = !track.visible;
    get().executeCommand({
      label: `${nextVisible ? 'Show' : 'Hide'} ${track.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, visible: nextVisible } : t)),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => (t.id === trackId ? { ...t, visible: !nextVisible } : t)),
      }),
    });
  },

  addAssetToTimeline: (assetId, targetTrackId, startFrame) => {
    const state = get();
    const asset = state.project.assets.find((a) => a.id === assetId);
    if (!asset || asset.missing) return null;

    const fps = state.project.settings.fps;
    const primaryTrack = findCompatibleTrack(
      state.project.tracks,
      asset.type,
      targetTrackId ?? state.selectedTrackId,
    );
    if (!primaryTrack) return null;

    const desiredStart = startFrame ?? state.playheadFrame;
    const durationFrames = getAssetDurationFrames(asset, fps);
    const resolvedStart = resolveNonOverlappingStart(
      primaryTrack.clips,
      desiredStart,
      durationFrames,
    );

    const hasLinkedAudio = asset.type === 'video' && (asset.audioChannels ?? 0) > 0;
    const linkedAudioTrack = hasLinkedAudio
      ? findCompatibleTrack(state.project.tracks, 'audio')
      : null;
    const groupId = linkedAudioTrack ? `grp_${Date.now().toString(36)}` : null;

    const mainClip = buildClipFromAsset(asset, primaryTrack.id, resolvedStart, fps, asset.type, groupId);
    const audioClip = linkedAudioTrack
      ? buildClipFromAsset(
          asset,
          linkedAudioTrack.id,
          resolveNonOverlappingStart(linkedAudioTrack.clips, resolvedStart, durationFrames),
          fps,
          'audio',
          groupId,
        )
      : null;

    const snapshotTracks = state.project.tracks;

    get().executeCommand({
      label: `Add ${asset.fileName}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((track) => {
          if (track.id === primaryTrack.id) {
            return {
              ...track,
              clips: [...track.clips, mainClip].sort((a, b) => a.startFrame - b.startFrame),
            };
          }
          if (audioClip && track.id === audioClip.trackId) {
            return {
              ...track,
              clips: [...track.clips, audioClip].sort((a, b) => a.startFrame - b.startFrame),
            };
          }
          return track;
        }),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: snapshotTracks,
      }),
    });

    set({
      selectedClipIds: audioClip ? [mainClip.id, audioClip.id] : [mainClip.id],
      selectedTrackId: primaryTrack.id,
    });
    return mainClip;
  },

  selectClips: (clipIds, append = false) => {
    if (!append) {
      // Automatically include linked group siblings when selecting a single clip
      const allClips = get().project.tracks.flatMap((t) => t.clips);
      const selectedSet = new Set(clipIds);
      for (const id of clipIds) {
        const target = allClips.find((c) => c.id === id);
        if (target?.groupId) {
          for (const sibling of allClips) {
            if (sibling.groupId === target.groupId) selectedSet.add(sibling.id);
          }
        }
      }
      set({ selectedClipIds: Array.from(selectedSet) });
      return;
    }

    const current = new Set(get().selectedClipIds);
    for (const id of clipIds) {
      if (current.has(id)) current.delete(id);
      else current.add(id);
    }
    set({ selectedClipIds: Array.from(current) });
  },

  moveClip: (clipId, targetTrackId, newStartFrame) => {
    const state = get();
    const sourceTrack = state.project.tracks.find((t) => t.clips.some((c) => c.id === clipId));
    const clip = sourceTrack?.clips.find((c) => c.id === clipId);
    const destTrack = state.project.tracks.find((t) => t.id === targetTrackId);

    if (!sourceTrack || !clip || !destTrack || sourceTrack.locked || destTrack.locked) return;
    if (!isClipCompatibleWithTrack(clip.type, destTrack.type)) return;

    const resolvedStart = resolveNonOverlappingStart(
      destTrack.clips,
      newStartFrame,
      clip.durationFrames,
      clip.id,
    );

    if (sourceTrack.id === destTrack.id && resolvedStart === clip.startFrame) return;

    const snapshotTracks = state.project.tracks;
    const movedClip: TimelineClip = {
      ...clip,
      trackId: destTrack.id,
      startFrame: resolvedStart,
    };

    get().executeCommand({
      label: `Move ${clip.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((track) => {
          let clips = track.clips.filter((c) => c.id !== clip.id);
          if (track.id === destTrack.id) {
            clips = [...clips, movedClip].sort((a, b) => a.startFrame - b.startFrame);
          }
          return { ...track, clips };
        }),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: snapshotTracks,
      }),
    });
  },

  trimClipLeft: (clipId, targetStartFrame) => {
    const state = get();
    const track = state.project.tracks.find((t) => t.clips.some((c) => c.id === clipId));
    const clip = track?.clips.find((c) => c.id === clipId);
    if (!track || !clip || track.locked) return;

    const asset = state.project.assets.find((a) => a.id === clip.assetId);
    const maxSourceFrames = asset ? getAssetDurationFrames(asset, state.project.settings.fps) : clip.sourceOutFrame;
    const trimmed = trimClipLeftEdge(clip, targetStartFrame, maxSourceFrames);
    if (trimmed.startFrame === clip.startFrame && trimmed.durationFrames === clip.durationFrames) return;

    const snapshotTracks = state.project.tracks;
    get().executeCommand({
      label: `Trim ${clip.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) =>
          t.id === track.id
            ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? trimmed : c)) }
            : t,
        ),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: snapshotTracks,
      }),
    });
  },

  trimClipRight: (clipId, targetEndFrame) => {
    const state = get();
    const track = state.project.tracks.find((t) => t.clips.some((c) => c.id === clipId));
    const clip = track?.clips.find((c) => c.id === clipId);
    if (!track || !clip || track.locked) return;

    const asset = state.project.assets.find((a) => a.id === clip.assetId);
    const maxSourceFrames = asset ? getAssetDurationFrames(asset, state.project.settings.fps) : clip.sourceOutFrame;
    const trimmed = trimClipRightEdge(clip, targetEndFrame, maxSourceFrames);
    if (trimmed.durationFrames === clip.durationFrames) return;

    const snapshotTracks = state.project.tracks;
    get().executeCommand({
      label: `Trim ${clip.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) =>
          t.id === track.id
            ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? trimmed : c)) }
            : t,
        ),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: snapshotTracks,
      }),
    });
  },

  splitClip: (clipId, atFrame) => {
    const state = get();
    const track = state.project.tracks.find((t) => t.clips.some((c) => c.id === clipId));
    const clip = track?.clips.find((c) => c.id === clipId);
    if (!track || !clip || track.locked) return;

    const result = splitClipAtFrame(clip, atFrame);
    if (!result) return;
    const [leftClip, rightClip] = result;
    const snapshotTracks = state.project.tracks;

    get().executeCommand({
      label: `Split ${clip.name}`,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => {
          if (t.id !== track.id) return t;
          const nextClips = t.clips
            .flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c]))
            .sort((a, b) => a.startFrame - b.startFrame);
          return { ...t, clips: nextClips };
        }),
      }),
      undo: (doc) => ({
        ...doc,
        tracks: snapshotTracks,
      }),
    });

    set({ selectedClipIds: [rightClip.id] });
  },

  splitAtPlayhead: () => {
    const state = get();
    const cut = state.playheadFrame;
    const selectedSet = new Set(state.selectedClipIds);
    const hasSelectedUnderPlayhead = state.project.tracks.some(
      (t) =>
        !t.locked &&
        t.clips.some(
          (c) =>
            selectedSet.has(c.id) &&
            cut > c.startFrame &&
            cut < c.startFrame + c.durationFrames,
        ),
    );
    let splitCount = 0;

    const snapshotTracks = state.project.tracks;
    const nextTracks = state.project.tracks.map((track) => {
      if (track.locked) return track;
      const nextClips: TimelineClip[] = [];
      for (const clip of track.clips) {
        const overlapsPlayhead = cut > clip.startFrame && cut < clip.startFrame + clip.durationFrames;
        const shouldSplit =
          overlapsPlayhead && (!hasSelectedUnderPlayhead || selectedSet.has(clip.id));
        if (shouldSplit) {
          const pair = splitClipAtFrame(clip, cut);
          if (pair) {
            nextClips.push(pair[0], pair[1]);
            splitCount += 1;
            continue;
          }
        }
        nextClips.push(clip);
      }
      return { ...track, clips: nextClips.sort((a, b) => a.startFrame - b.startFrame) };
    });

    if (splitCount === 0) return 0;

    get().executeCommand({
      label: `Split ${splitCount} clip(s)`,
      execute: (doc) => ({ ...doc, tracks: nextTracks }),
      undo: (doc) => ({ ...doc, tracks: snapshotTracks }),
    });
    return splitCount;
  },

  deleteSelectedClips: (ripple = false) => {
    const state = get();
    if (state.selectedClipIds.length === 0) return;
    const idSet = new Set(state.selectedClipIds);
    const snapshotTracks = state.project.tracks;
    const nextTracks = removeClipsFromTracks(snapshotTracks, idSet, ripple);

    get().executeCommand({
      label: ripple ? 'Ripple delete clip(s)' : 'Delete clip(s)',
      execute: (doc) => ({ ...doc, tracks: nextTracks }),
      undo: (doc) => ({ ...doc, tracks: snapshotTracks }),
    });
    set({ selectedClipIds: [] });
  },

  duplicateSelectedClips: () => {
    const state = get();
    if (state.selectedClipIds.length === 0) return;
    const idSet = new Set(state.selectedClipIds);
    const snapshotTracks = state.project.tracks;
    const createdIds: string[] = [];

    const nextTracks = state.project.tracks.map((track) => {
      if (track.locked) return track;
      const toDup = track.clips.filter((c) => idSet.has(c.id));
      if (toDup.length === 0) return track;
      let updatedClips = [...track.clips];
      for (const clip of toDup) {
        const start = resolveNonOverlappingStart(
          updatedClips,
          clip.startFrame + clip.durationFrames,
          clip.durationFrames,
        );
        const clone: TimelineClip = {
          ...clip,
          id: `clip_${Math.random().toString(36).slice(2, 10)}`,
          startFrame: start,
          groupId: null,
        };
        createdIds.push(clone.id);
        updatedClips.push(clone);
      }
      return { ...track, clips: updatedClips.sort((a, b) => a.startFrame - b.startFrame) };
    });

    if (createdIds.length === 0) return;
    get().executeCommand({
      label: `Duplicate ${createdIds.length} clip(s)`,
      execute: (doc) => ({ ...doc, tracks: nextTracks }),
      undo: (doc) => ({ ...doc, tracks: snapshotTracks }),
    });
    set({ selectedClipIds: createdIds });
  },

  copySelectedClips: () => {
    const state = get();
    if (state.selectedClipIds.length === 0) return;
    const idSet = new Set(state.selectedClipIds);
    const selected = state.project.tracks.flatMap((t) => t.clips.filter((c) => idSet.has(c.id)));
    if (selected.length > 0) {
      set({ clipboardClips: selected });
    }
  },

  pasteClipsAtPlayhead: () => {
    const state = get();
    if (state.clipboardClips.length === 0) return;
    const minStart = Math.min(...state.clipboardClips.map((c) => c.startFrame));
    const snapshotTracks = state.project.tracks;
    const pastedIds: string[] = [];

    let workingTracks = state.project.tracks.map((t) => ({ ...t, clips: [...t.clips] }));

    for (const src of state.clipboardClips) {
      const targetTrack =
        findCompatibleTrack(workingTracks, src.type === 'audio' ? 'audio' : 'video', src.trackId) ??
        findCompatibleTrack(workingTracks, src.type === 'audio' ? 'audio' : 'video');
      if (!targetTrack) continue;

      const offset = src.startFrame - minStart;
      const resolvedStart = resolveNonOverlappingStart(
        targetTrack.clips,
        state.playheadFrame + offset,
        src.durationFrames,
      );

      const pasted: TimelineClip = {
        ...src,
        id: `clip_${Math.random().toString(36).slice(2, 10)}`,
        trackId: targetTrack.id,
        startFrame: resolvedStart,
        groupId: null,
      };
      pastedIds.push(pasted.id);
      workingTracks = workingTracks.map((t) =>
        t.id === targetTrack.id
          ? { ...t, clips: [...t.clips, pasted].sort((a, b) => a.startFrame - b.startFrame) }
          : t,
      );
    }

    if (pastedIds.length === 0) return;
    get().executeCommand({
      label: `Paste ${pastedIds.length} clip(s)`,
      execute: (doc) => ({ ...doc, tracks: workingTracks }),
      undo: (doc) => ({ ...doc, tracks: snapshotTracks }),
    });
    set({ selectedClipIds: pastedIds });
  },

  detachOrUnlinkClips: (clipIds) => {
    if (clipIds.length === 0) return;
    const idSet = new Set(clipIds);
    const snapshotTracks = get().project.tracks;
    get().executeCommand({
      label: 'Unlink clips',
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) => (idSet.has(c.id) ? { ...c, groupId: null } : c)),
        })),
      }),
      undo: (doc) => ({ ...doc, tracks: snapshotTracks }),
    });
  },

  updateClipProperties: (clipId, patch, label = 'Update clip') => {
    const snapshotTracks = get().project.tracks;
    get().executeCommand({
      label,
      execute: (doc) => ({
        ...doc,
        tracks: doc.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
        })),
      }),
      undo: (doc) => ({ ...doc, tracks: snapshotTracks }),
    });
  },

  addMarker: (frame, label) => {
    const targetFrame = clampFrame(frame ?? get().playheadFrame, 0);
    const marker: TimelineMarker = {
      id: `m_${Date.now().toString(36)}`,
      frame: targetFrame,
      label: label?.trim() || `Marker @ ${targetFrame}`,
      color: '#3b82f6',
    };
    get().executeCommand({
      label: 'Add timeline marker',
      execute: (doc) => ({
        ...doc,
        markers: [...doc.markers, marker].sort((a, b) => a.frame - b.frame),
      }),
      undo: (doc) => ({
        ...doc,
        markers: doc.markers.filter((m) => m.id !== marker.id),
      }),
    });
  },

  removeMarker: (markerId) => {
    const existing = get().project.markers.find((m) => m.id === markerId);
    if (!existing) return;
    get().executeCommand({
      label: 'Remove timeline marker',
      execute: (doc) => ({
        ...doc,
        markers: doc.markers.filter((m) => m.id !== markerId),
      }),
      undo: (doc) => ({
        ...doc,
        markers: [...doc.markers, existing].sort((a, b) => a.frame - b.frame),
      }),
    });
  },

  renameProject: (name) => {
    const trimmed = name.trim().slice(0, 80);
    const prevName = get().project.name;
    if (!trimmed || trimmed === prevName) return;
    get().executeCommand({
      label: 'Rename project',
      execute: (doc) => ({ ...doc, name: trimmed }),
      undo: (doc) => ({ ...doc, name: prevName }),
    });
  },

  updateProjectSettings: (patch) => {
    const prevSettings = get().project.settings;
    get().executeCommand({
      label: 'Update project settings',
      execute: (doc) => ({
        ...doc,
        settings: { ...doc.settings, ...patch },
      }),
      undo: (doc) => ({
        ...doc,
        settings: prevSettings,
      }),
    });
  },

  resetProject: (name = 'Untitled Sequence') => {
    history = new CommandHistory<ProjectDocument>(100);
    set({
      project: createDefaultProject(name),
      isDirty: false,
      playheadFrame: 0,
      isPlaying: false,
      timelineDurationFrames: 30 * 60,
      selectedAssetId: null,
      selectedTrackId: 'track_v1',
      selectedClipIds: [],
      ...getHistoryState(),
    });
  },

  setPlayheadFrame: (frame) => {
    const max = get().timelineDurationFrames;
    set({ playheadFrame: clampFrame(frame, 0, max) });
  },

  stepFrames: (delta) => {
    const current = get().playheadFrame;
    const max = get().timelineDurationFrames;
    set({ playheadFrame: clampFrame(current + delta, 0, max), isPlaying: false });
  },

  setPlaying: (playing) => {
    set({ isPlaying: playing });
  },

  goToStart: () => {
    set({ playheadFrame: 0, isPlaying: false });
  },

  goToEnd: () => {
    set({ playheadFrame: get().timelineDurationFrames, isPlaying: false });
  },

  selectTrack: (selectedTrackId) => set({ selectedTrackId }),
}));
