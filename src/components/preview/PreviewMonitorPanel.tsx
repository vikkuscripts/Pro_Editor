import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Shield,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import { PREVIEW_QUALITIES, type PreviewQualityId } from '@shared/hardware';
import { toMediaProtocolUrl } from '@shared/mediaUrl';
import type { MediaAsset, TimelineClip, Track } from '@shared/project';
import { Button } from '@/components/ui/Button';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { useWorkspaceStore, type PreviewZoomMode } from '@/stores/useWorkspaceStore';
import { getStudioForgeAPI } from '@/utils/electronBridge';
import { framesToTimecode } from '@/utils/timecode';

interface ActiveVisualClip {
  track: Track;
  clip: TimelineClip;
  asset: MediaAsset;
}

interface ActiveAudioClip {
  track: Track;
  clip: TimelineClip;
  asset: MediaAsset;
}

function getClipSourceSeconds(clip: TimelineClip, playheadFrame: number, fps: number): number {
  const safeFps = Math.max(1, fps);
  const offsetFrames = Math.max(0, playheadFrame - clip.startFrame);
  return (clip.sourceInFrame + offsetFrames * clip.speed) / safeFps;
}

export function PreviewMonitorPanel() {
  const project = useProjectStore((s) => s.project);
  const playheadFrame = useProjectStore((s) => s.playheadFrame);
  const isPlaying = useProjectStore((s) => s.isPlaying);
  const timelineDurationFrames = useProjectStore((s) => s.timelineDurationFrames);
  const setPlayheadFrame = useProjectStore((s) => s.setPlayheadFrame);
  const stepFrames = useProjectStore((s) => s.stepFrames);
  const setPlaying = useProjectStore((s) => s.setPlaying);
  const goToStart = useProjectStore((s) => s.goToStart);
  const goToEnd = useProjectStore((s) => s.goToEnd);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);

  const showSafeAreas = useWorkspaceStore((s) => s.showSafeAreas);
  const toggleSafeAreas = useWorkspaceStore((s) => s.toggleSafeAreas);
  const previewZoom = useWorkspaceStore((s) => s.previewZoom);
  const setPreviewZoom = useWorkspaceStore((s) => s.setPreviewZoom);

  const isElectron = useSystemStore((s) => s.isElectron);
  const windowState = useSystemStore((s) => s.windowState);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const [stageSize, setStageSize] = useState({ width: 640, height: 360 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setStageSize({
        width: Math.max(120, Math.floor(entry.contentRect.width - 24)),
        height: Math.max(100, Math.floor(entry.contentRect.height - 24)),
      });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Frame-accurate playback clock
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    let frameAccumulator = 0;
    const fps = Math.max(1, project.settings.fps);

    const tick = (now: number) => {
      const deltaSec = (now - lastTs) / 1000;
      lastTs = now;
      frameAccumulator += deltaSec * fps;

      if (frameAccumulator >= 1) {
        const wholeFrames = Math.floor(frameAccumulator);
        frameAccumulator -= wholeFrames;
        const state = useProjectStore.getState();
        const nextFrame = state.playheadFrame + wholeFrames;
        if (nextFrame >= state.timelineDurationFrames) {
          state.setPlayheadFrame(state.timelineDurationFrames);
          state.setPlaying(false);
          return;
        }
        state.setPlayheadFrame(nextFrame);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, project.settings.fps]);

  const assetMap = useMemo(
    () => new Map(project.assets.map((a) => [a.id, a])),
    [project.assets],
  );

  const activeVisuals = useMemo<ActiveVisualClip[]>(() => {
    const result: ActiveVisualClip[] = [];
    // Tracks in project.tracks have top video tracks first; render bottom-to-top for natural layering
    const visualTracks = project.tracks
      .filter((t) => t.type !== 'audio' && t.visible && !t.muted)
      .slice()
      .reverse();

    for (const track of visualTracks) {
      const clip = track.clips.find(
        (c) => playheadFrame >= c.startFrame && playheadFrame < c.startFrame + c.durationFrames,
      );
      if (!clip) continue;
      const asset = assetMap.get(clip.assetId);
      if (asset && !asset.missing) {
        result.push({ track, clip, asset });
      }
    }
    return result;
  }, [assetMap, playheadFrame, project.tracks]);

  const activeAudios = useMemo<ActiveAudioClip[]>(() => {
    const audioTracks = project.tracks.filter((t) => t.type === 'audio');
    const anySolo = audioTracks.some((t) => t.solo);
    const result: ActiveAudioClip[] = [];

    for (const track of audioTracks) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;

      const clip = track.clips.find(
        (c) => playheadFrame >= c.startFrame && playheadFrame < c.startFrame + c.durationFrames,
      );
      if (!clip) continue;
      const asset = assetMap.get(clip.assetId);
      if (asset && !asset.missing) {
        result.push({ track, clip, asset });
      }
    }
    return result;
  }, [assetMap, playheadFrame, project.tracks]);

  // Synchronize HTML5 <video> and <audio> elements to current timeline playhead
  useEffect(() => {
    const fps = project.settings.fps;

    for (const { clip } of activeVisuals) {
      const el = videoRefs.current.get(clip.id);
      if (!el) continue;
      const targetTime = getClipSourceSeconds(clip, playheadFrame, fps);
      el.playbackRate = Math.max(0.25, Math.min(4, clip.speed));

      const drift = Math.abs(el.currentTime - targetTime);
      if ((!isPlaying && drift > 0.04) || (isPlaying && drift > 0.28)) {
        if (el.readyState >= 1) {
          el.currentTime = targetTime;
        }
      }

      if (isPlaying && el.paused) {
        void el.play().catch(() => {});
      } else if (!isPlaying && !el.paused) {
        el.pause();
      }
    }

    for (const { clip, track } of activeAudios) {
      const el = audioRefs.current.get(clip.id);
      if (!el) continue;
      const targetTime = getClipSourceSeconds(clip, playheadFrame, fps);
      el.playbackRate = Math.max(0.25, Math.min(4, clip.speed));
      const gainLinear = Math.pow(10, (clip.volumeDb + track.volumeDb) / 20);
      el.volume = Math.max(0, Math.min(1, gainLinear));

      const drift = Math.abs(el.currentTime - targetTime);
      if ((!isPlaying && drift > 0.04) || (isPlaying && drift > 0.25)) {
        if (el.readyState >= 1) {
          el.currentTime = targetTime;
        }
      }

      if (isPlaying && el.paused) {
        void el.play().catch(() => {});
      } else if (!isPlaying && !el.paused) {
        el.pause();
      }
    }
  }, [activeAudios, activeVisuals, isPlaying, playheadFrame, project.settings.fps]);

  const aspect = project.settings.width / Math.max(1, project.settings.height);
  let frameWidth = stageSize.width;
  let frameHeight = Math.round(frameWidth / aspect);
  if (frameHeight > stageSize.height) {
    frameHeight = stageSize.height;
    frameWidth = Math.round(frameHeight * aspect);
  }

  if (previewZoom !== 'fit') {
    const scale = Number(previewZoom);
    frameWidth = Math.round(Math.min(stageSize.width * 1.8, project.settings.width * scale * 0.45));
    frameHeight = Math.round(frameWidth / aspect);
  }

  const handleToggleFullscreen = () => {
    const api = getStudioForgeAPI();
    if (api) {
      void api.window.setFullScreen(!windowState.isFullScreen);
    }
  };

  return (
    <section className="h-full bg-studio-panel flex flex-col min-w-0 overflow-hidden">
      <div className="h-8 px-2.5 border-b border-studio-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
            Program
          </span>
          <span className="text-xs text-studio-text truncate">{project.name}</span>
          <span className="text-2xs px-1.5 py-0.5 rounded bg-studio-bg border border-studio-border text-studio-muted font-mono hidden sm:inline">
            {project.settings.width}×{project.settings.height}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <label className="flex items-center gap-1 text-2xs text-studio-muted">
            <span className="hidden md:inline">Preview</span>
            <select
              aria-label="Preview Resolution"
              value={project.settings.previewQuality}
              onChange={(e) =>
                updateProjectSettings({ previewQuality: e.target.value as PreviewQualityId })
              }
              className="h-6 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs text-studio-text focus:outline-none focus:border-studio-accent"
            >
              {PREVIEW_QUALITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </label>

          <select
            aria-label="Preview Zoom"
            value={previewZoom}
            onChange={(e) => setPreviewZoom(e.target.value as PreviewZoomMode)}
            className="h-6 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs text-studio-text focus:outline-none focus:border-studio-accent"
          >
            <option value="fit">Fit</option>
            <option value="0.5">50%</option>
            <option value="1">100%</option>
            <option value="2">200%</option>
          </select>

          <Button
            size="icon"
            variant="ghost"
            active={showSafeAreas}
            onClick={() => toggleSafeAreas()}
            title="Toggle Safe-Area Guides (Action 90% / Title 80%)"
          >
            <Shield className="w-3.5 h-3.5" />
          </Button>

          <Button
            size="icon"
            variant="ghost"
            disabled={!isElectron}
            onClick={handleToggleFullscreen}
            title="Toggle Fullscreen Preview (F11)"
          >
            {windowState.isFullScreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </Button>
        </div>
      </div>

      <div
        ref={stageRef}
        className="flex-1 bg-[#0b0c0e] flex items-center justify-center overflow-auto relative p-3"
      >
        <div
          style={{ width: `${frameWidth}px`, height: `${frameHeight}px` }}
          className="relative bg-[#040506] border border-studio-borderStrong/70 shadow-2xl flex items-center justify-center overflow-hidden shrink-0"
        >
          {activeVisuals.length > 0 ? (
            activeVisuals.map(({ clip, asset }) => {
              const src = toMediaProtocolUrl(asset.filePath);
              const style = {
                opacity: clip.transform.opacity,
                transform: `translate(${clip.transform.x}px, ${clip.transform.y}px) scale(${
                  clip.transform.scaleX * (clip.transform.flipHorizontal ? -1 : 1)
                }, ${clip.transform.scaleY * (clip.transform.flipVertical ? -1 : 1)}) rotate(${
                  clip.transform.rotation
                }deg)`,
              };

              if (clip.type === 'image') {
                return (
                  <img
                    key={clip.id}
                    src={src}
                    alt={clip.name}
                    style={style}
                    className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                  />
                );
              }

              return (
                <video
                  key={clip.id}
                  ref={(node) => {
                    if (node) videoRefs.current.set(clip.id, node);
                    else videoRefs.current.delete(clip.id);
                  }}
                  src={src}
                  muted
                  playsInline
                  preload="auto"
                  style={style}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />
              );
            })
          ) : (
            <div className="text-center space-y-1.5 px-4 pointer-events-none">
              <div className="text-xs font-mono text-studio-accent tracking-wider">
                {framesToTimecode(playheadFrame, project.settings.fps)}
              </div>
              <div className="text-2xs text-studio-muted font-mono">
                {project.settings.width}×{project.settings.height} · {project.settings.fps} FPS ·{' '}
                {project.settings.aspectRatio}
              </div>
              <div className="text-2xs text-studio-subtle">
                {activeAudios.length > 0
                  ? `Audio playing (${activeAudios.map((a) => a.clip.name).join(', ')})`
                  : 'Place a video, image, or audio clip on the timeline to preview'}
              </div>
            </div>
          )}

          {/* Hidden synchronized audio elements for active audio tracks */}
          {activeAudios.map(({ clip, asset }) => (
            <audio
              key={clip.id}
              ref={(node) => {
                if (node) audioRefs.current.set(clip.id, node);
                else audioRefs.current.delete(clip.id);
              }}
              src={toMediaProtocolUrl(asset.filePath)}
              preload="auto"
            />
          ))}

          {showSafeAreas && (
            <div className="absolute inset-0 pointer-events-none z-20">
              <div
                className="absolute border border-dashed border-sky-400/50"
                style={{ inset: '5%' }}
                title="Action Safe (90%)"
              />
              <div
                className="absolute border border-dashed border-amber-400/50"
                style={{ inset: '10%' }}
                title="Title Safe (80%)"
              />
              <div className="absolute left-1/2 top-1/2 w-4 h-px -translate-x-1/2 bg-sky-400/40" />
              <div className="absolute left-1/2 top-1/2 h-4 w-px -translate-y-1/2 bg-sky-400/40" />
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-studio-border bg-[#15171c] px-3 py-1.5 shrink-0 space-y-1.5">
        <div className="flex items-center gap-2">
          <input
            aria-label="Preview Scrubber"
            type="range"
            min={0}
            max={timelineDurationFrames}
            value={playheadFrame}
            onChange={(e) => {
              setPlaying(false);
              setPlayheadFrame(Number(e.target.value));
            }}
            className="w-full h-1.5 accent-studio-accent cursor-pointer bg-studio-bg rounded-lg"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span
            data-testid="monitor-timecode"
            className="text-xs font-mono text-studio-accent min-w-[92px]"
          >
            {framesToTimecode(playheadFrame, project.settings.fps)}
          </span>

          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" onClick={goToStart} title="Go to Start (Home)">
              <SkipBack className="w-3.5 h-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => stepFrames(-1)}
              title="Previous Frame (Left Arrow)"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              size="icon"
              variant="default"
              onClick={() => setPlaying(!isPlaying)}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              className="w-8 h-7"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                setPlaying(false);
                setPlayheadFrame(0);
              }}
              title="Stop"
            >
              <Square className="w-3 h-3" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => stepFrames(1)}
              title="Next Frame (Right Arrow)"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button size="icon" variant="ghost" onClick={goToEnd} title="Go to End (End)">
              <SkipForward className="w-3.5 h-3.5" />
            </Button>
          </div>

          <div className="text-2xs font-mono text-studio-muted min-w-[92px] text-right">
            {framesToTimecode(timelineDurationFrames, project.settings.fps)}
          </div>
        </div>
      </div>
    </section>
  );
}
