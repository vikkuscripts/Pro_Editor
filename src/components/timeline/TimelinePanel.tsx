import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import {
  Bookmark,
  Camera,
  Copy,
  Eye,
  EyeOff,
  Film,
  Link2Off,
  Lock,
  Magnet,
  Merge,
  MousePointer2,
  Plus,
  Scissors,
  Trash2,
  Type,
  Unlock,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toMediaProtocolUrl } from '@shared/mediaUrl';
import type { TimelineClip, Track } from '@shared/project';
import { Button } from '@/components/ui/Button';
import { MasterMeter } from '@/components/audio-mixer/MasterMeter';
import { TimelineWaveformCanvas } from '@/components/audio-mixer/WaveformStrip';
import {
  computeSnapPoints,
  isClipCompatibleWithTrack,
  snapFrame,
} from '@/engine/timeline/clipOperations';
import {
  computeRulerIntervals,
  frameToPixel,
  pixelToFrame,
} from '@/engine/timeline/rulerMath';
import { useProjectStore } from '@/stores/useProjectStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { getStudioForgeAPI } from '@/utils/electronBridge';
import { framesToTimecode } from '@/utils/timecode';
import { cn } from '@/utils/cn';

const TRACK_HEADER_WIDTH = 196;
const RULER_HEIGHT = 28;
const TRACK_ROW_HEIGHT = 52;

type ClipInteractionMode = 'move' | 'trim-left' | 'trim-right';

interface ActiveClipDrag {
  mode: ClipInteractionMode;
  clip: TimelineClip;
  originTrackId: string;
  startClientX: number;
  startClientY: number;
  currentFrame: number;
  currentEndFrame: number;
  targetTrackId: string;
}

const CLIP_STYLE_BY_TYPE: Record<TimelineClip['type'], string> = {
  video: 'bg-[#1e4370] border-[#3875be] text-blue-50',
  audio: 'bg-[#175545] border-[#299377] text-emerald-50',
  image: 'bg-[#563375] border-[#8c52be] text-purple-50',
  text: 'bg-[#733f20] border-[#b56638] text-orange-50',
  adjustment: 'bg-[#3b3f4e] border-[#666d85] text-slate-100',
};

export function TimelinePanel() {
  const project = useProjectStore((s) => s.project);
  const waveforms = useProjectStore((s) => s.waveforms);
  const playheadFrame = useProjectStore((s) => s.playheadFrame);
  const timelineDurationFrames = useProjectStore((s) => s.timelineDurationFrames);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const selectedClipIds = useProjectStore((s) => s.selectedClipIds);
  const setPlayheadFrame = useProjectStore((s) => s.setPlayheadFrame);
  const setPlaying = useProjectStore((s) => s.setPlaying);
  const selectTrack = useProjectStore((s) => s.selectTrack);
  const selectClips = useProjectStore((s) => s.selectClips);
  const addTrack = useProjectStore((s) => s.addTrack);
  const removeTrack = useProjectStore((s) => s.removeTrack);
  const renameTrack = useProjectStore((s) => s.renameTrack);
  const toggleTrackMute = useProjectStore((s) => s.toggleTrackMute);
  const toggleTrackSolo = useProjectStore((s) => s.toggleTrackSolo);
  const toggleTrackLock = useProjectStore((s) => s.toggleTrackLock);
  const toggleTrackVisibility = useProjectStore((s) => s.toggleTrackVisibility);
  const addAssetToTimeline = useProjectStore((s) => s.addAssetToTimeline);
  const addTextClip = useProjectStore((s) => s.addTextClip);
  const moveClip = useProjectStore((s) => s.moveClip);
  const trimClipLeft = useProjectStore((s) => s.trimClipLeft);
  const trimClipRight = useProjectStore((s) => s.trimClipRight);
  const splitClip = useProjectStore((s) => s.splitClip);
  const splitAtPlayhead = useProjectStore((s) => s.splitAtPlayhead);
  const deleteSelectedClips = useProjectStore((s) => s.deleteSelectedClips);
  const duplicateSelectedClips = useProjectStore((s) => s.duplicateSelectedClips);
  const detachOrUnlinkClips = useProjectStore((s) => s.detachOrUnlinkClips);
  const createFreezeFrameAtPlayhead = useProjectStore((s) => s.createFreezeFrameAtPlayhead);
  const joinSelectedClips = useProjectStore((s) => s.joinSelectedClips);
  const addMarker = useProjectStore((s) => s.addMarker);
  const removeMarker = useProjectStore((s) => s.removeMarker);

  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const setActiveTool = useWorkspaceStore((s) => s.setActiveTool);
  const snapEnabled = useWorkspaceStore((s) => s.snapEnabled);
  const toggleSnap = useWorkspaceStore((s) => s.toggleSnap);
  const ppf = useWorkspaceStore((s) => s.timelinePixelsPerFrame);
  const setTimelinePixelsPerFrame = useWorkspaceStore((s) => s.setTimelinePixelsPerFrame);
  const zoomTimelineBy = useWorkspaceStore((s) => s.zoomTimelineBy);
  const showNotice = useWorkspaceStore((s) => s.showNotice);

  const rulerCanvasRef = useRef<HTMLCanvasElement>(null);
  const lanesScrollRef = useRef<HTMLDivElement>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(900);
  const [scrubbing, setScrubbing] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [trackNameDraft, setTrackNameDraft] = useState('');
  const [dropPreview, setDropPreview] = useState<{ trackId: string; frame: number } | null>(null);
  const [clipDrag, setClipDrag] = useState<ActiveClipDrag | null>(null);

  const assetMap = new Map(project.assets.map((a) => [a.id, a]));
  const totalContentWidth = Math.max(
    viewportWidth,
    Math.ceil(frameToPixel(timelineDurationFrames, ppf)) + 160,
  );

  useEffect(() => {
    const el = lanesScrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setViewportWidth(Math.max(240, Math.floor(entry.contentRect.width)));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Draw crisp HiDPI time ruler
  useEffect(() => {
    const canvas = rulerCanvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewportWidth * dpr);
    canvas.height = Math.floor(RULER_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, viewportWidth, RULER_HEIGHT);
    ctx.fillStyle = '#15171c';
    ctx.fillRect(0, 0, viewportWidth, RULER_HEIGHT);

    const { majorFrames, minorFrames } = computeRulerIntervals(ppf, project.settings.fps);
    const startFrame = Math.max(
      0,
      Math.floor(pixelToFrame(scrollLeft, ppf) / minorFrames) * minorFrames,
    );
    const endFrame = Math.min(
      timelineDurationFrames,
      pixelToFrame(scrollLeft + viewportWidth, ppf) + majorFrames,
    );

    ctx.fillStyle = '#949ba8';
    ctx.font = '10px "JetBrains Mono", Consolas, monospace';
    ctx.textBaseline = 'top';

    for (let f = startFrame; f <= endFrame; f += minorFrames) {
      const x = Math.round(frameToPixel(f, ppf) - scrollLeft) + 0.5;
      if (x < -20 || x > viewportWidth + 20) continue;

      const isMajor = f % majorFrames === 0;
      ctx.beginPath();
      ctx.strokeStyle = isMajor ? '#4a5264' : '#2a2e39';
      ctx.moveTo(x, isMajor ? 13 : 20);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();

      if (isMajor) {
        ctx.fillText(framesToTimecode(f, project.settings.fps), x + 4, 3);
      }
    }

    for (const marker of project.markers) {
      const mx = frameToPixel(marker.frame, ppf) - scrollLeft;
      if (mx < -10 || mx > viewportWidth + 10) continue;
      ctx.fillStyle = marker.color;
      ctx.beginPath();
      ctx.moveTo(mx, RULER_HEIGHT - 1);
      ctx.lineTo(mx - 5, RULER_HEIGHT - 9);
      ctx.lineTo(mx + 5, RULER_HEIGHT - 9);
      ctx.closePath();
      ctx.fill();
    }

    const px = frameToPixel(playheadFrame, ppf) - scrollLeft;
    if (px >= -12 && px <= viewportWidth + 12) {
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.moveTo(px - 6, 0);
      ctx.lineTo(px + 6, 0);
      ctx.lineTo(px + 6, 9);
      ctx.lineTo(px, 16);
      ctx.lineTo(px - 6, 9);
      ctx.closePath();
      ctx.fill();
    }
  }, [ppf, project.markers, project.settings.fps, playheadFrame, scrollLeft, timelineDurationFrames, viewportWidth]);

  // Global clip move/trim drag listeners
  useEffect(() => {
    if (!clipDrag) return;

    const snapPoints = snapEnabled
      ? computeSnapPoints(
          project.tracks,
          project.markers,
          playheadFrame,
          new Set([clipDrag.clip.id]),
        )
      : [];
    const snapThresholdFrames = Math.max(2, Math.round(10 / ppf));

    const handleMove = (e: globalThis.PointerEvent) => {
      const dx = e.clientX - clipDrag.startClientX;
      const deltaFrames = Math.round(dx / ppf);

      if (clipDrag.mode === 'move') {
        const rawStart = Math.max(0, clipDrag.clip.startFrame + deltaFrames);
        const snappedStart = snapEnabled
          ? snapFrame(rawStart, snapPoints, snapThresholdFrames)
          : rawStart;

        let nextTrackId = clipDrag.originTrackId;
        const lanesEl = lanesScrollRef.current;
        if (lanesEl) {
          const rect = lanesEl.getBoundingClientRect();
          const relY = e.clientY - rect.top;
          const rowIdx = Math.max(
            0,
            Math.min(project.tracks.length - 1, Math.floor(relY / TRACK_ROW_HEIGHT)),
          );
          const hoveredTrack = project.tracks[rowIdx];
          if (
            hoveredTrack &&
            !hoveredTrack.locked &&
            isClipCompatibleWithTrack(clipDrag.clip.type, hoveredTrack.type)
          ) {
            nextTrackId = hoveredTrack.id;
          }
        }

        setClipDrag((prev) =>
          prev ? { ...prev, currentFrame: snappedStart, targetTrackId: nextTrackId } : null,
        );
      } else if (clipDrag.mode === 'trim-left') {
        const rawStart = Math.max(
          0,
          Math.min(
            clipDrag.clip.startFrame + clipDrag.clip.durationFrames - 1,
            clipDrag.clip.startFrame + deltaFrames,
          ),
        );
        const snapped = snapEnabled
          ? snapFrame(rawStart, snapPoints, snapThresholdFrames)
          : rawStart;
        setClipDrag((prev) => (prev ? { ...prev, currentFrame: snapped } : null));
      } else {
        const rawEnd = Math.max(
          clipDrag.clip.startFrame + 1,
          clipDrag.clip.startFrame + clipDrag.clip.durationFrames + deltaFrames,
        );
        const snapped = snapEnabled
          ? snapFrame(rawEnd, snapPoints, snapThresholdFrames)
          : rawEnd;
        setClipDrag((prev) => (prev ? { ...prev, currentEndFrame: snapped } : null));
      }
    };

    const handleUp = () => {
      if (clipDrag.mode === 'move') {
        moveClip(clipDrag.clip.id, clipDrag.targetTrackId, clipDrag.currentFrame);
      } else if (clipDrag.mode === 'trim-left') {
        trimClipLeft(clipDrag.clip.id, clipDrag.currentFrame);
      } else {
        trimClipRight(clipDrag.clip.id, clipDrag.currentEndFrame);
      }
      setClipDrag(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [clipDrag, moveClip, playheadFrame, ppf, project.markers, project.tracks, snapEnabled, trimClipLeft, trimClipRight]);

  const scrubAtClientX = (clientX: number) => {
    const canvas = rulerCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const localX = clientX - rect.left + scrollLeft;
    setPlaying(false);
    setPlayheadFrame(pixelToFrame(localX, ppf));
  };

  const handleRulerPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    scrubAtClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!scrubbing) return;
    scrubAtClientX(e.clientX);
  };

  const handleRulerPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (scrubbing) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setScrubbing(false);
    }
  };

  const handleWheelZoom = (e: WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomTimelineBy(e.deltaY < 0 ? 1.18 : 0.85);
    }
  };

  const handleFitTimeline = () => {
    const targetPpf = Math.max(0.2, (viewportWidth - 40) / Math.max(1, timelineDurationFrames));
    setTimelinePixelsPerFrame(targetPpf);
  };

  const computeDropFrame = (clientX: number, trackEl: HTMLDivElement): number => {
    const rect = trackEl.getBoundingClientRect();
    const localX = Math.max(0, clientX - rect.left);
    const rawFrame = pixelToFrame(localX, ppf);
    if (!snapEnabled) return rawFrame;
    const points = computeSnapPoints(project.tracks, project.markers, playheadFrame);
    return snapFrame(rawFrame, points, Math.max(2, Math.round(10 / ppf)));
  };

  const handleTrackDragOver = (e: DragEvent<HTMLDivElement>, track: Track) => {
    const isAssetDrag = e.dataTransfer.types.includes('application/x-studioforge-asset');
    const isFileDrag = e.dataTransfer.types.includes('Files');
    if (!isAssetDrag && !isFileDrag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDropPreview({
      trackId: track.id,
      frame: computeDropFrame(e.clientX, e.currentTarget),
    });
  };

  const handleTrackDrop = async (e: DragEvent<HTMLDivElement>, track: Track) => {
    e.preventDefault();
    const dropFrame = computeDropFrame(e.clientX, e.currentTarget);
    setDropPreview(null);

    if (track.locked) {
      showNotice('warning', `Track ${track.name} is locked.`);
      return;
    }

    const assetPayload = e.dataTransfer.getData('application/x-studioforge-asset');
    if (assetPayload) {
      try {
        const parsed = JSON.parse(assetPayload) as { assetId?: string };
        if (parsed.assetId) {
          const added = addAssetToTimeline(parsed.assetId, track.id, dropFrame);
          if (!added) {
            showNotice('warning', `Asset cannot be placed on ${track.type} track ${track.name}.`);
          }
        }
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    const api = getStudioForgeAPI();
    const files = Array.from(e.dataTransfer.files ?? []);
    if (api && files.length > 0) {
      const paths = files.map((f) => api.files.getPathForFile(f)).filter(Boolean);
      if (paths.length > 0) {
        const res = await api.media.importPaths({
          filePaths: paths,
          projectFps: project.settings.fps,
        });
        if (res.assets.length > 0) {
          useProjectStore.getState().addAssets(res.assets);
          let cursor = dropFrame;
          for (const asset of res.assets) {
            const added = useProjectStore.getState().addAssetToTimeline(asset.id, track.id, cursor);
            if (added) {
              cursor = added.startFrame + added.durationFrames;
            }
            if (asset.type === 'audio' || (asset.type === 'video' && (asset.audioChannels ?? 0) > 0)) {
              void api.media
                .getWaveform(asset.id, asset.filePath)
                .then((wf) => {
                  if (wf.peaks.length > 0) useProjectStore.getState().setWaveform(asset.id, wf);
                })
                .catch(() => {});
            }
          }
        } else if (res.errors.length > 0) {
          showNotice('error', res.errors[0].reason);
        }
      }
    }
  };

  const startClipDrag = (
    e: PointerEvent<HTMLElement>,
    mode: ClipInteractionMode,
    clip: TimelineClip,
    track: Track,
  ) => {
    e.stopPropagation();
    if (track.locked) return;

    if (activeTool === 'razor' && mode === 'move') {
      const lanesEl = lanesScrollRef.current;
      if (lanesEl) {
        const rect = lanesEl.getBoundingClientRect();
        const clickFrame = pixelToFrame(e.clientX - rect.left + lanesEl.scrollLeft, ppf);
        splitClip(clip.id, clickFrame);
      }
      return;
    }

    selectTrack(track.id);
    if (!selectedClipIds.includes(clip.id) || e.ctrlKey || e.metaKey) {
      selectClips([clip.id], e.ctrlKey || e.metaKey);
    }

    setClipDrag({
      mode,
      clip,
      originTrackId: track.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      currentFrame: clip.startFrame,
      currentEndFrame: clip.startFrame + clip.durationFrames,
      targetTrackId: track.id,
    });
  };

  const videoTrackCount = project.tracks.filter((t) => t.type === 'video' || t.type === 'adjustment').length;
  const audioTrackCount = project.tracks.filter((t) => t.type === 'audio').length;
  const playheadX = frameToPixel(playheadFrame, ppf);
  const hasSelection = selectedClipIds.length > 0;

  return (
    <section className="h-full bg-studio-panel flex flex-col min-w-0 overflow-hidden">
      {/* Timeline Toolbar */}
      <div className="h-9 px-2.5 border-b border-studio-border bg-[#15171c] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            active={activeTool === 'select'}
            onClick={() => setActiveTool('select')}
            title="Selection Tool (V)"
          >
            <MousePointer2 className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            active={activeTool === 'razor'}
            onClick={() => setActiveTool('razor')}
            title="Razor / Split Tool (C)"
          >
            <Scissors className="w-3.5 h-3.5" />
          </Button>

          <div className="h-4 w-px bg-studio-border mx-1" />

          <Button
            size="xs"
            variant="subtle"
            onClick={() => {
              const count = splitAtPlayhead();
              if (count === 0) {
                showNotice('info', 'Move playhead inside a clip to split at playhead.');
              }
            }}
            title="Split at Playhead (Ctrl+K)"
          >
            <Scissors className="w-3 h-3" />
            <span className="hidden md:inline">Split</span>
          </Button>

          <Button
            size="icon"
            variant="ghost"
            disabled={!hasSelection}
            onClick={() => duplicateSelectedClips()}
            title="Duplicate Selected Clips (Ctrl+D)"
          >
            <Copy className="w-3.5 h-3.5" />
          </Button>

          <Button
            size="icon"
            variant="ghost"
            disabled={selectedClipIds.length < 2}
            onClick={() => {
              if (!joinSelectedClips()) {
                showNotice('info', 'Select 2+ clips from the same source on one track to join.');
              }
            }}
            title="Join / Merge Selected Clips"
          >
            <Merge className="w-3.5 h-3.5" />
          </Button>

          <Button
            size="icon"
            variant="ghost"
            onClick={() => {
              if (!createFreezeFrameAtPlayhead()) {
                showNotice('info', 'Position playhead over a video clip to create a freeze frame.');
              }
            }}
            title="Create Freeze Frame at Playhead"
          >
            <Camera className="w-3.5 h-3.5" />
          </Button>

          <Button
            size="icon"
            variant="ghost"
            disabled={!hasSelection}
            onClick={() => detachOrUnlinkClips(selectedClipIds)}
            title="Unlink Audio / Video Group"
          >
            <Link2Off className="w-3.5 h-3.5" />
          </Button>

          <Button
            size="icon"
            variant="ghost"
            disabled={!hasSelection}
            onClick={() => deleteSelectedClips(false)}
            title="Delete Selected Clips (Delete)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>

          <div className="h-4 w-px bg-studio-border mx-1" />

          <Button
            size="icon"
            variant="ghost"
            active={snapEnabled}
            onClick={() => toggleSnap()}
            title="Toggle Timeline Snapping (S)"
          >
            <Magnet className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="xs"
            variant="subtle"
            onClick={() => addMarker()}
            title="Add Marker at Playhead (M)"
          >
            <Bookmark className="w-3 h-3 text-studio-accent" />
            <span className="hidden lg:inline">Marker</span>
          </Button>

          <div className="h-4 w-px bg-studio-border mx-1" />

          <Button
            size="xs"
            variant="subtle"
            onClick={() => addTextClip('plain', 'New Title')}
            title="Add Text / Title Overlay at Playhead"
          >
            <Type className="w-3 h-3 text-amber-400" />
            <span>Title</span>
          </Button>

          <Button
            size="xs"
            variant="subtle"
            onClick={() => addTrack('video')}
            title="Add Video Track"
          >
            <Plus className="w-3 h-3 text-blue-400" />
            <span>Video</span>
          </Button>
          <Button
            size="xs"
            variant="subtle"
            onClick={() => addTrack('audio')}
            title="Add Audio Track"
          >
            <Plus className="w-3 h-3 text-emerald-400" />
            <span>Audio</span>
          </Button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid="timeline-playhead-tc"
            className="text-xs font-mono text-studio-accent hidden md:inline"
          >
            {framesToTimecode(playheadFrame, project.settings.fps)}
          </span>

          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => zoomTimelineBy(0.8)}
              title="Zoom Out Timeline"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>
            <input
              aria-label="Timeline Zoom"
              type="range"
              min={0.2}
              max={12}
              step={0.1}
              value={ppf}
              onChange={(e) => setTimelinePixelsPerFrame(Number(e.target.value))}
              className="w-24 h-1.5 accent-studio-accent cursor-pointer"
            />
            <Button
              size="icon"
              variant="ghost"
              onClick={() => zoomTimelineBy(1.25)}
              title="Zoom In Timeline"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>
            <Button size="xs" variant="subtle" onClick={handleFitTimeline} title="Fit Timeline">
              Fit
            </Button>
          </div>
        </div>
      </div>

      {/* Main Timeline Body + Master Meter */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Ruler Row */}
          <div className="h-[28px] flex border-b border-studio-border shrink-0">
            <div
              style={{ width: TRACK_HEADER_WIDTH }}
              className="shrink-0 bg-[#15171c] border-r border-studio-border px-2.5 flex items-center justify-between text-2xs text-studio-muted"
            >
              <span className="font-semibold uppercase tracking-wider">Tracks</span>
              <span className="font-mono text-studio-subtle">
                {videoTrackCount}V / {audioTrackCount}A
              </span>
            </div>

            <div className="flex-1 min-w-0 overflow-hidden bg-[#15171c]">
              <canvas
                ref={rulerCanvasRef}
                onPointerDown={handleRulerPointerDown}
                onPointerMove={handleRulerPointerMove}
                onPointerUp={handleRulerPointerUp}
                onPointerCancel={handleRulerPointerUp}
                className="w-full h-full block cursor-ew-resize"
              />
            </div>
          </div>

          {/* Scrollable Track Rows */}
          <div className="flex-1 flex min-h-0 overflow-y-auto overflow-x-hidden">
            {/* Track Headers */}
            <div
              style={{ width: TRACK_HEADER_WIDTH }}
              className="shrink-0 border-r border-studio-border bg-[#16181d] divide-y divide-studio-border"
            >
              {project.tracks.map((track) => {
                const isAudio = track.type === 'audio';
                const isText = track.type === 'text';
                const canDelete = isAudio ? audioTrackCount > 1 : isText ? true : videoTrackCount > 1;
                const isSelected = selectedTrackId === track.id;

                return (
                  <div
                    key={track.id}
                    style={{ height: TRACK_ROW_HEIGHT }}
                    onClick={() => selectTrack(track.id)}
                    className={cn(
                      'px-2 flex items-center justify-between gap-1.5 cursor-pointer border-l-2 transition-colors',
                      isAudio
                        ? 'border-l-emerald-500'
                        : isText
                          ? 'border-l-amber-500'
                          : 'border-l-blue-500',
                      isSelected ? 'bg-studio-elevated' : 'hover:bg-studio-elevated/50',
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isAudio ? (
                        <Volume2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : isText ? (
                        <Type className="w-3 h-3 text-amber-400 shrink-0" />
                      ) : (
                        <Film className="w-3 h-3 text-blue-400 shrink-0" />
                      )}

                      {editingTrackId === track.id ? (
                        <input
                          autoFocus
                          value={trackNameDraft}
                          onChange={(e) => setTrackNameDraft(e.target.value)}
                          onBlur={() => {
                            renameTrack(track.id, trackNameDraft);
                            setEditingTrackId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              renameTrack(track.id, trackNameDraft);
                              setEditingTrackId(null);
                            }
                            if (e.key === 'Escape') {
                              setEditingTrackId(null);
                            }
                          }}
                          className="w-14 h-5 px-1 text-2xs bg-studio-bg border border-studio-accent rounded text-studio-text"
                        />
                      ) : (
                        <span
                          onDoubleClick={() => {
                            setEditingTrackId(track.id);
                            setTrackNameDraft(track.name);
                          }}
                          title="Double-click to rename track"
                          className="text-xs font-medium text-studio-text truncate max-w-[54px]"
                        >
                          {track.name}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {!isAudio && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleTrackVisibility(track.id);
                          }}
                          title={track.visible ? 'Hide track' : 'Show track'}
                          className={cn(
                            'w-5 h-5 rounded flex items-center justify-center text-2xs',
                            track.visible
                              ? 'text-studio-muted hover:text-studio-text hover:bg-studio-hover'
                              : 'text-amber-400 bg-amber-950/50',
                          )}
                        >
                          {track.visible ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTrackMute(track.id);
                        }}
                        title="Mute track"
                        className={cn(
                          'w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center',
                          track.muted
                            ? 'bg-red-600/80 text-white'
                            : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover',
                        )}
                      >
                        M
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTrackSolo(track.id);
                        }}
                        title="Solo track"
                        className={cn(
                          'w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center',
                          track.solo
                            ? 'bg-amber-500 text-black'
                            : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover',
                        )}
                      >
                        S
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTrackLock(track.id);
                        }}
                        title={track.locked ? 'Unlock track' : 'Lock track'}
                        className={cn(
                          'w-5 h-5 rounded flex items-center justify-center',
                          track.locked
                            ? 'text-amber-300 bg-amber-950/50'
                            : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover',
                        )}
                      >
                        {track.locked ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                      </button>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeTrack(track.id);
                          }}
                          title={`Remove track ${track.name}`}
                          className="w-5 h-5 rounded flex items-center justify-center text-studio-subtle hover:text-red-400 hover:bg-studio-hover"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Track Lanes Canvas Area */}
            <div
              ref={lanesScrollRef}
              onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
              onWheel={handleWheelZoom}
              className="flex-1 overflow-x-auto overflow-y-hidden bg-[#111317] relative"
            >
              <div style={{ width: totalContentWidth }} className="relative min-h-full">
                {project.tracks.map((track) => {
                  const isDropTarget = dropPreview?.trackId === track.id;
                  return (
                    <div
                      key={track.id}
                      data-testid={`track-lane-${track.id}`}
                      style={{ height: TRACK_ROW_HEIGHT }}
                      onDragOver={(e) => handleTrackDragOver(e, track)}
                      onDragLeave={() => setDropPreview(null)}
                      onDrop={(e) => void handleTrackDrop(e, track)}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const clickX = e.clientX - rect.left;
                        selectTrack(track.id);
                        selectClips([]);
                        setPlaying(false);
                        setPlayheadFrame(pixelToFrame(clickX, ppf));
                      }}
                      className={cn(
                        'border-b border-studio-border/80 relative flex items-center',
                        track.locked && 'opacity-60 bg-[#17191f]',
                        selectedTrackId === track.id && 'bg-studio-elevated/20',
                        isDropTarget && 'bg-studio-accentMuted/30',
                      )}
                    >
                      {track.clips.length === 0 && (
                        <span className="text-2xs text-studio-subtle/60 pl-3 pointer-events-none select-none">
                          {track.name} · Drop media here
                        </span>
                      )}

                      {isDropTarget && dropPreview && (
                        <div
                          style={{ left: frameToPixel(dropPreview.frame, ppf) }}
                          className="absolute top-1 bottom-1 w-0.5 bg-studio-accent pointer-events-none z-20"
                        />
                      )}

                      {track.clips.map((clip) => {
                        const isDraggingThis = clipDrag?.clip.id === clip.id;
                        const displayStart =
                          isDraggingThis && clipDrag.mode === 'move'
                            ? clipDrag.currentFrame
                            : isDraggingThis && clipDrag.mode === 'trim-left'
                              ? clipDrag.currentFrame
                              : clip.startFrame;
                        const displayDuration =
                          isDraggingThis && clipDrag.mode === 'trim-left'
                            ? clip.startFrame + clip.durationFrames - clipDrag.currentFrame
                            : isDraggingThis && clipDrag.mode === 'trim-right'
                              ? clipDrag.currentEndFrame - clip.startFrame
                              : clip.durationFrames;

                        const leftPx = frameToPixel(displayStart, ppf);
                        const widthPx = Math.max(8, frameToPixel(displayDuration, ppf));
                        const isSelected = selectedClipIds.includes(clip.id);
                        const asset = assetMap.get(clip.assetId);
                        const thumbUrl =
                          asset?.thumbnailPath && clip.type !== 'audio' && clip.type !== 'text'
                            ? toMediaProtocolUrl(asset.thumbnailPath)
                            : null;
                        const wf = clip.type === 'audio' ? waveforms[clip.assetId] : undefined;
                        const totalAssetFrames = asset ? Math.max(1, asset.durationFrames) : clip.durationFrames;
                        const startRatio = Math.max(0, Math.min(0.99, clip.sourceInFrame / totalAssetFrames));
                        const endRatio = Math.max(
                          startRatio + 0.01,
                          Math.min(1, clip.sourceOutFrame / totalAssetFrames),
                        );
                        const hasKeyframes = clip.keyframes.some((k) => k.points.length > 0);

                        return (
                          <div
                            key={clip.id}
                            data-testid={`timeline-clip-${clip.id}`}
                            style={{ left: leftPx, width: widthPx }}
                            onPointerDown={(e) => startClipDrag(e, 'move', clip, track)}
                            onClick={(e) => e.stopPropagation()}
                            className={cn(
                              'absolute top-1 bottom-1 rounded border overflow-hidden select-none flex items-stretch group transition-shadow',
                              CLIP_STYLE_BY_TYPE[clip.type],
                              activeTool === 'razor' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing',
                              isSelected && 'ring-2 ring-blue-300 shadow-lg z-10',
                              isDraggingThis && 'opacity-85',
                            )}
                          >
                            {/* Left trim handle */}
                            <div
                              onPointerDown={(e) => startClipDrag(e, 'trim-left', clip, track)}
                              title="Drag to trim clip start"
                              className="w-1.5 shrink-0 cursor-ew-resize bg-black/25 hover:bg-blue-400/80 transition-colors z-10"
                            />

                            {/* Clip body */}
                            <div className="flex-1 min-w-0 flex items-center gap-1.5 px-1.5 overflow-hidden relative">
                              {wf && wf.peaks.length > 0 && (
                                <div className="absolute inset-x-0 bottom-0 pointer-events-none">
                                  <TimelineWaveformCanvas
                                    peaks={wf.peaks}
                                    widthPx={widthPx}
                                    heightPx={30}
                                    startRatio={startRatio}
                                    endRatio={endRatio}
                                  />
                                </div>
                              )}

                              {thumbUrl && widthPx > 46 && (
                                <img
                                  src={thumbUrl}
                                  alt=""
                                  draggable={false}
                                  className="h-8 w-11 object-cover rounded-sm shrink-0 border border-black/30 pointer-events-none relative z-10"
                                />
                              )}

                              <div className="min-w-0 flex-1 relative z-10">
                                <div className="text-[11px] font-medium truncate leading-tight drop-shadow-sm">
                                  {clip.textConfig ? clip.textConfig.text : clip.name}
                                </div>
                                {widthPx > 65 && (
                                  <div className="text-[9px] font-mono opacity-80 truncate">
                                    {(displayDuration / Math.max(1, project.settings.fps)).toFixed(1)}s
                                    {clip.speed !== 1 ? ` · ${clip.speed}×` : ''}
                                    {clip.effects.filter((f) => f.enabled).length > 0
                                      ? ` · fx(${clip.effects.filter((f) => f.enabled).length})`
                                      : ''}
                                    {hasKeyframes ? ' · ◆' : ''}
                                  </div>
                                )}
                              </div>
                            </div>

                            {clip.transitionIn && (
                              <div
                                title={`In: ${clip.transitionIn.type}`}
                                className="absolute left-1.5 top-0 w-2 h-2 bg-sky-300/90 rounded-br pointer-events-none"
                              />
                            )}
                            {clip.transitionOut && (
                              <div
                                title={`Out: ${clip.transitionOut.type}`}
                                className="absolute right-1.5 top-0 w-2 h-2 bg-sky-300/90 rounded-bl pointer-events-none"
                              />
                            )}

                            {/* Right trim handle */}
                            <div
                              onPointerDown={(e) => startClipDrag(e, 'trim-right', clip, track)}
                              title="Drag to trim clip end"
                              className="w-1.5 shrink-0 cursor-ew-resize bg-black/25 hover:bg-blue-400/80 transition-colors z-10"
                            />
                          </div>
                        );
                      })}
                    </div>
                  );
                })}

                {/* Marker vertical guides */}
                {project.markers.map((marker) => (
                  <button
                    key={marker.id}
                    type="button"
                    title={`${marker.label} (Click to jump, Right-click to remove)`}
                    onClick={() => setPlayheadFrame(marker.frame)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      removeMarker(marker.id);
                    }}
                    style={{ left: frameToPixel(marker.frame, ppf) }}
                    className="absolute top-0 bottom-0 w-px bg-blue-400/35 hover:bg-blue-400 z-10"
                  />
                ))}

                {/* Playhead Line */}
                <div
                  style={{ transform: `translateX(${playheadX}px)` }}
                  className="absolute top-0 bottom-0 w-px bg-studio-accent pointer-events-none z-20 shadow-[0_0_6px_rgba(59,130,246,0.7)]"
                />
              </div>
            </div>
          </div>
        </div>

        <MasterMeter />
      </div>
    </section>
  );
}
