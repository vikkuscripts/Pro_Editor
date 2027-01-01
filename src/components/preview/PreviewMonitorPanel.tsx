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
import { computePreviewCssFilters } from '@/engine/effects/effectRegistry';
import { evaluateClipAtLocalFrame } from '@/engine/keyframes/keyframeEngine';
import { computeTransitionVisualState } from '@/engine/transitions/transitionRegistry';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { useWorkspaceStore, type PreviewZoomMode } from '@/stores/useWorkspaceStore';
import { getStudioForgeAPI } from '@/utils/electronBridge';
import { framesToTimecode } from '@/utils/timecode';

interface ActiveVisualClip {
  track: Track;
  clip: TimelineClip;
  asset: MediaAsset | null;
}

interface ActiveAudioClip {
  track: Track;
  clip: TimelineClip;
  asset: MediaAsset;
}

function getClipSourceSeconds(clip: TimelineClip, playheadFrame: number, fps: number): number {
  const safeFps = Math.max(1, fps);
  if (clip.freezeFrame) {
    return clip.sourceInFrame / safeFps;
  }
  const offsetFrames = Math.max(0, playheadFrame - clip.startFrame);
  const progress = offsetFrames * clip.speed;
  const rawFrame = clip.reverse
    ? Math.max(clip.sourceInFrame, clip.sourceOutFrame - progress)
    : clip.sourceInFrame + progress;
  return rawFrame / safeFps;
}

function resolvePlaybackSourcePath(asset: MediaAsset, proxyProfile: string): string {
  if (
    asset.type === 'video' &&
    proxyProfile !== 'original' &&
    asset.proxyStatus === 'ready' &&
    asset.proxyPath
  ) {
    return asset.proxyPath;
  }
  return asset.filePath;
}

export function PreviewMonitorPanel() {
  const project = useProjectStore((s) => s.project);
  const waveforms = useProjectStore((s) => s.waveforms);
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
  const setAudioLevels = useSystemStore((s) => s.setAudioLevels);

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
    const visualTracks = project.tracks
      .filter((t) => t.type !== 'audio' && t.visible && !t.muted)
      .slice()
      .reverse();

    for (const track of visualTracks) {
      const clip = track.clips.find(
        (c) => playheadFrame >= c.startFrame && playheadFrame < c.startFrame + c.durationFrames,
      );
      if (!clip) continue;
      if (clip.type === 'text') {
        result.push({ track, clip, asset: null });
        continue;
      }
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

  // Synchronize HTML5 <video>/<audio> + update real-time Master Stereo Peak Meter
  useEffect(() => {
    const fps = project.settings.fps;
    const masterDb = project.settings.masterVolumeDb ?? 0;

    for (const { clip } of activeVisuals) {
      if (clip.type !== 'video') continue;
      const el = videoRefs.current.get(clip.id);
      if (!el) continue;
      const targetTime = getClipSourceSeconds(clip, playheadFrame, fps);
      el.playbackRate = Math.max(0.25, Math.min(4, clip.speed));

      const drift = Math.abs(el.currentTime - targetTime);
      if ((!isPlaying && drift > 0.04) || (isPlaying && drift > 0.28) || clip.freezeFrame) {
        if (el.readyState >= 1) {
          el.currentTime = targetTime;
        }
      }

      if (isPlaying && !clip.freezeFrame && !clip.reverse && el.paused) {
        void el.play().catch(() => {});
      } else if ((!isPlaying || clip.freezeFrame || clip.reverse) && !el.paused) {
        el.pause();
      }
    }

    let leftPeak = 0;
    let rightPeak = 0;

    for (const { clip, track } of activeAudios) {
      const el = audioRefs.current.get(clip.id);
      const localFrame = Math.max(0, playheadFrame - clip.startFrame);
      const kfVals = evaluateClipAtLocalFrame(clip, localFrame);

      // Fade in / out envelope
      let fadeFactor = 1;
      if (clip.fadeInFrames > 0 && localFrame < clip.fadeInFrames) {
        fadeFactor *= localFrame / clip.fadeInFrames;
      }
      if (clip.fadeOutFrames > 0 && localFrame > clip.durationFrames - clip.fadeOutFrames) {
        fadeFactor *= Math.max(0, (clip.durationFrames - localFrame) / clip.fadeOutFrames);
      }

      const gainLinear = Math.pow(10, (kfVals.volumeDb + track.volumeDb + masterDb) / 20) * fadeFactor;
      const clampedVol = Math.max(0, Math.min(1, gainLinear));

      if (el) {
        const targetTime = getClipSourceSeconds(clip, playheadFrame, fps);
        el.playbackRate = Math.max(0.25, Math.min(4, clip.speed));
        el.volume = clampedVol;

        const drift = Math.abs(el.currentTime - targetTime);
        if ((!isPlaying && drift > 0.04) || (isPlaying && drift > 0.25)) {
          if (el.readyState >= 1) el.currentTime = targetTime;
        }

        if (isPlaying && el.paused) {
          void el.play().catch(() => {});
        } else if (!isPlaying && !el.paused) {
          el.pause();
        }
      }

      if (isPlaying) {
        const wf = waveforms[clip.assetId];
        const sourceSec = getClipSourceSeconds(clip, playheadFrame, fps);
        const peakSample = wf
          ? wf.peaks[Math.min(wf.peaks.length - 1, Math.max(0, Math.floor(sourceSec * wf.peaksPerSecond)))] ?? 0.3
          : 0.35;
        const pan = Math.max(-1, Math.min(1, track.pan + clip.pan));
        const lGain = pan <= 0 ? 1 : 1 - pan;
        const rGain = pan >= 0 ? 1 : 1 + pan;
        leftPeak = Math.min(1, leftPeak + peakSample * clampedVol * lGain);
        rightPeak = Math.min(1, rightPeak + peakSample * clampedVol * rGain);
      }
    }

    setAudioLevels(isPlaying ? leftPeak : 0, isPlaying ? rightPeak : 0);
  }, [activeAudios, activeVisuals, isPlaying, playheadFrame, project.settings.fps, project.settings.masterVolumeDb, setAudioLevels, waveforms]);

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

  const anyProxyPlaying = activeVisuals.some(
    (v) =>
      v.asset?.type === 'video' &&
      project.settings.proxyProfile !== 'original' &&
      v.asset.proxyStatus === 'ready',
  );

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
          {anyProxyPlaying && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-600/20 border border-blue-500/40 text-blue-300 font-mono">
              PROXY {project.settings.proxyProfile}
            </span>
          )}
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
              const localFrame = Math.max(0, playheadFrame - clip.startFrame);
              const kf = evaluateClipAtLocalFrame(clip, localFrame);
              const tr = computeTransitionVisualState(clip, localFrame);
              const fx = computePreviewCssFilters(clip.effects);

              const scaleFactor = frameWidth / Math.max(1, project.settings.width);
              const tx = kf.x * scaleFactor;
              const ty = kf.y * scaleFactor;
              const sx = kf.scaleX * (clip.transform.flipHorizontal ? -1 : 1);
              const sy = kf.scaleY * (clip.transform.flipVertical ? -1 : 1);

              const combinedOpacity = Math.max(0, Math.min(1, kf.opacity * tr.opacityMultiplier));
              const combinedFilter = [fx.filterCss, tr.filterExtra].filter(Boolean).join(' ') || undefined;
              const cropInset =
                clip.crop.top > 0 || clip.crop.right > 0 || clip.crop.bottom > 0 || clip.crop.left > 0
                  ? `inset(${clip.crop.top}% ${clip.crop.right}% ${clip.crop.bottom}% ${clip.crop.left}%)`
                  : tr.clipPath;

              if (clip.type === 'text' && clip.textConfig) {
                const tc = clip.textConfig;
                const fontPx = Math.max(10, Math.round(tc.fontSize * scaleFactor));
                const animProgress = Math.min(1, localFrame / 10);
                const textSlide =
                  tc.animation === 'slide-up' ? (1 - animProgress) * 16 : 0;
                const textScale = tc.animation === 'zoom' ? 0.8 + 0.2 * animProgress : 1;
                const textOpacity =
                  tc.animation === 'fade' || tc.animation === 'slide-up'
                    ? combinedOpacity * animProgress
                    : combinedOpacity;

                return (
                  <div
                    key={clip.id}
                    style={{
                      opacity: textOpacity,
                      transform: `translate(${tx}px, ${ty + textSlide}px) scale(${sx * textScale}, ${sy * textScale}) rotate(${kf.rotation}deg)`,
                      justifyContent:
                        tc.align === 'left'
                          ? 'flex-start'
                          : tc.align === 'right'
                            ? 'flex-end'
                            : 'center',
                      alignItems: tc.template === 'lower-third' ? 'flex-end' : 'center',
                    }}
                    className="absolute inset-0 p-[6%] flex pointer-events-none z-10"
                  >
                    <div
                      style={{
                        fontFamily: tc.fontFamily,
                        fontSize: `${fontPx}px`,
                        fontWeight: tc.fontWeight,
                        color: tc.color,
                        textAlign: tc.align,
                        backgroundColor:
                          tc.backgroundOpacity > 0.01
                            ? `${tc.backgroundColor}${Math.round(tc.backgroundOpacity * 255)
                                .toString(16)
                                .padStart(2, '0')}`
                            : 'transparent',
                        WebkitTextStroke:
                          tc.outlineWidth > 0
                            ? `${Math.max(0.5, tc.outlineWidth * scaleFactor)}px ${tc.outlineColor}`
                            : undefined,
                        textShadow: tc.shadow ? '0 2px 6px rgba(0,0,0,0.8)' : undefined,
                      }}
                      className="px-3 py-1 rounded whitespace-pre-wrap leading-tight max-w-full"
                    >
                      {tc.text}
                    </div>
                  </div>
                );
              }

              if (!asset) return null;
              const resolvedPath = resolvePlaybackSourcePath(asset, project.settings.proxyProfile);
              const src = toMediaProtocolUrl(resolvedPath);
              const mediaStyle = {
                opacity: combinedOpacity,
                filter: combinedFilter,
                clipPath: cropInset,
                transform: `translate(${tx}px, ${ty}px) scale(${sx}, ${sy}) rotate(${kf.rotation}deg) ${tr.transformExtra}`,
              };

              return (
                <div key={clip.id} className="absolute inset-0 overflow-hidden pointer-events-none">
                  {clip.type === 'image' ? (
                    <img
                      src={src}
                      alt={clip.name}
                      style={mediaStyle}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <video
                      ref={(node) => {
                        if (node) videoRefs.current.set(clip.id, node);
                        else videoRefs.current.delete(clip.id);
                      }}
                      src={src}
                      muted
                      playsInline
                      preload="auto"
                      style={mediaStyle}
                      className="w-full h-full object-contain"
                    />
                  )}
                  {fx.vignetteStrength > 0 && (
                    <div
                      style={{
                        background: `radial-gradient(circle, transparent 45%, rgba(0,0,0,${Math.min(0.85, fx.vignetteStrength * 0.75)}) 100%)`,
                      }}
                      className="absolute inset-0 pointer-events-none"
                    />
                  )}
                </div>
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
                  : 'Place a video, image, audio, or text clip on the timeline to preview'}
              </div>
            </div>
          )}

          {/* Hidden synchronized audio elements */}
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
