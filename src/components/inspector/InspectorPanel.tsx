import { Sliders, Sparkles, Volume2, Diamond } from 'lucide-react';
import type { AspectRatioId, PreviewQualityId, ProxyProfileId } from '@shared/hardware';
import { useProjectStore } from '@/stores/useProjectStore';
import { useWorkspaceStore, type InspectorTab } from '@/stores/useWorkspaceStore';
import { framesToTimecode } from '@/utils/timecode';
import { cn } from '@/utils/cn';

const TABS: Array<{ id: InspectorTab; label: string; icon: typeof Sliders }> = [
  { id: 'properties', label: 'Properties', icon: Sliders },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'audio', label: 'Audio', icon: Volume2 },
  { id: 'keyframes', label: 'Keyframes', icon: Diamond },
];

const ASPECT_RESOLUTIONS: Record<Exclude<AspectRatioId, 'custom'>, { w: number; h: number }> = {
  '16:9': { w: 1920, h: 1080 },
  '9:16': { w: 1080, h: 1920 },
  '1:1': { w: 1080, h: 1080 },
  '4:3': { w: 1440, h: 1080 },
};

const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4];

export function InspectorPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const selectedClipIds = useProjectStore((s) => s.selectedClipIds);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const updateClipProperties = useProjectStore((s) => s.updateClipProperties);
  const trimClipRight = useProjectStore((s) => s.trimClipRight);

  const inspectorTab = useWorkspaceStore((s) => s.inspectorTab);
  const setInspectorTab = useWorkspaceStore((s) => s.setInspectorTab);

  const selectedTrack = project.tracks.find((t) => t.id === selectedTrackId) ?? null;
  const primaryClip =
    selectedClipIds.length > 0
      ? project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipIds[0]) ?? null
      : null;

  return (
    <aside className="h-full bg-studio-panel flex flex-col min-w-0 overflow-hidden">
      <div
        role="tablist"
        aria-label="Inspector Tabs"
        className="h-8 border-b border-studio-border flex items-center px-1 gap-0.5 shrink-0"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = inspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setInspectorTab(tab.id)}
              className={cn(
                'flex-1 h-6 rounded px-1.5 text-2xs font-medium flex items-center justify-center gap-1 transition-colors',
                active
                  ? 'bg-studio-elevated text-studio-text border border-studio-borderStrong'
                  : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover/60',
              )}
            >
              <Icon className="w-3 h-3" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="px-2.5 py-2 border-b border-studio-border bg-[#15171c] flex items-center justify-between text-2xs shrink-0 gap-2">
        <span className="text-studio-muted uppercase tracking-wider font-semibold truncate">
          {primaryClip
            ? `Clip: ${primaryClip.name}`
            : selectedTrack
              ? `Track: ${selectedTrack.name}`
              : 'Sequence Inspector'}
        </span>
        <span className="font-mono text-studio-subtle shrink-0">
          {project.settings.width}×{project.settings.height}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {inspectorTab === 'properties' && (
          <>
            {primaryClip ? (
              <div className="rounded border border-studio-border bg-studio-elevated/40 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-2xs font-semibold uppercase tracking-wider text-studio-muted">
                    Clip Timing & Transform
                  </span>
                  <span className="text-2xs font-mono uppercase text-studio-accent">
                    {primaryClip.type}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-2xs font-mono">
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Start</div>
                    <div className="text-studio-text mt-0.5">
                      {framesToTimecode(primaryClip.startFrame, project.settings.fps)}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Duration</div>
                    <div className="text-studio-text mt-0.5">
                      {framesToTimecode(primaryClip.durationFrames, project.settings.fps)}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Source In</div>
                    <div className="text-studio-text mt-0.5">
                      {framesToTimecode(primaryClip.sourceInFrame, project.settings.fps)}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Source Out</div>
                    <div className="text-studio-text mt-0.5">
                      {framesToTimecode(primaryClip.sourceOutFrame, project.settings.fps)}
                    </div>
                  </div>
                </div>

                {primaryClip.type === 'image' && (
                  <label className="block space-y-1">
                    <span className="text-2xs text-studio-muted block">
                      Image Duration (seconds)
                    </span>
                    <input
                      type="number"
                      min={0.5}
                      max={300}
                      step={0.5}
                      value={Number(
                        (primaryClip.durationFrames / Math.max(1, project.settings.fps)).toFixed(1),
                      )}
                      onChange={(e) => {
                        const sec = Math.max(0.5, Number(e.target.value) || 1);
                        const nextFrames = Math.round(sec * project.settings.fps);
                        trimClipRight(primaryClip.id, primaryClip.startFrame + nextFrames);
                      }}
                      className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text font-mono"
                    />
                  </label>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-2xs">
                    <span className="text-studio-muted">Playback Speed</span>
                    <span className="font-mono text-studio-text">{primaryClip.speed}×</span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {SPEED_PRESETS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() =>
                          updateClipProperties(primaryClip.id, { speed: spd }, `Set speed ${spd}x`)
                        }
                        className={cn(
                          'h-6 rounded border text-2xs font-mono',
                          primaryClip.speed === spd
                            ? 'bg-studio-accent border-blue-500 text-white'
                            : 'bg-studio-bg border-studio-border text-studio-muted hover:text-studio-text',
                        )}
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>
                </div>

                {primaryClip.type !== 'audio' && (
                  <div className="space-y-2 pt-1 border-t border-studio-border">
                    <label className="block space-y-1">
                      <div className="flex justify-between text-2xs">
                        <span className="text-studio-muted">Opacity</span>
                        <span className="font-mono text-studio-text">
                          {Math.round(primaryClip.transform.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={primaryClip.transform.opacity}
                        onChange={(e) =>
                          updateClipProperties(
                            primaryClip.id,
                            {
                              transform: {
                                ...primaryClip.transform,
                                opacity: Number(e.target.value),
                              },
                            },
                            'Adjust clip opacity',
                          )
                        }
                        className="w-full h-1.5 accent-studio-accent cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex justify-between text-2xs">
                        <span className="text-studio-muted">Scale</span>
                        <span className="font-mono text-studio-text">
                          {Math.round(primaryClip.transform.scaleX * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={2.5}
                        step={0.05}
                        value={primaryClip.transform.scaleX}
                        onChange={(e) => {
                          const scale = Number(e.target.value);
                          updateClipProperties(
                            primaryClip.id,
                            {
                              transform: {
                                ...primaryClip.transform,
                                scaleX: scale,
                                scaleY: scale,
                              },
                            },
                            'Adjust clip scale',
                          );
                        }}
                        className="w-full h-1.5 accent-studio-accent cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex justify-between text-2xs">
                        <span className="text-studio-muted">Rotation</span>
                        <span className="font-mono text-studio-text">
                          {primaryClip.transform.rotation}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={primaryClip.transform.rotation}
                        onChange={(e) =>
                          updateClipProperties(
                            primaryClip.id,
                            {
                              transform: {
                                ...primaryClip.transform,
                                rotation: Number(e.target.value),
                              },
                            },
                            'Rotate clip',
                          )
                        }
                        className="w-full h-1.5 accent-studio-accent cursor-pointer"
                      />
                    </label>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded border border-studio-border bg-studio-bg/50 p-2.5 text-2xs text-studio-muted">
                Click any timeline clip to inspect or adjust its timing, speed, scale, rotation, and
                opacity.
              </div>
            )}

            <div className="rounded border border-studio-border bg-studio-elevated/40 p-2.5 space-y-2.5">
              <div className="text-2xs font-semibold uppercase tracking-wider text-studio-muted">
                Sequence Settings
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Aspect Ratio</span>
                  <select
                    value={project.settings.aspectRatio}
                    onChange={(e) => {
                      const ratio = e.target.value as AspectRatioId;
                      if (ratio !== 'custom') {
                        const dims = ASPECT_RESOLUTIONS[ratio];
                        updateProjectSettings({
                          aspectRatio: ratio,
                          width: dims.w,
                          height: dims.h,
                        });
                      } else {
                        updateProjectSettings({ aspectRatio: ratio });
                      }
                    }}
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text"
                  >
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Vertical</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="4:3">4:3 Classic</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Frame Rate</span>
                  <select
                    value={project.settings.fps}
                    onChange={(e) => updateProjectSettings({ fps: Number(e.target.value) })}
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text"
                  >
                    <option value={24}>24 FPS</option>
                    <option value={25}>25 FPS</option>
                    <option value={30}>30 FPS</option>
                    <option value={50}>50 FPS</option>
                    <option value={60}>60 FPS</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Preview Quality</span>
                  <select
                    value={project.settings.previewQuality}
                    onChange={(e) =>
                      updateProjectSettings({
                        previewQuality: e.target.value as PreviewQualityId,
                      })
                    }
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text"
                  >
                    <option value="360p">360p Low CPU</option>
                    <option value="540p">540p Default</option>
                    <option value="720p">720p HD</option>
                    <option value="full">Full Native</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Proxy Profile</span>
                  <select
                    value={project.settings.proxyProfile}
                    onChange={(e) =>
                      updateProjectSettings({
                        proxyProfile: e.target.value as ProxyProfileId,
                      })
                    }
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text"
                  >
                    <option value="360p">360p Proxy</option>
                    <option value="540p">540p (960×540)</option>
                    <option value="720p">720p Proxy</option>
                    <option value="original">Original Media</option>
                  </select>
                </label>
              </div>
            </div>
          </>
        )}

        {inspectorTab === 'audio' && (
          primaryClip && primaryClip.type === 'audio' ? (
            <div className="rounded border border-studio-border bg-studio-elevated/40 p-2.5 space-y-2.5">
              <div className="text-2xs font-semibold uppercase tracking-wider text-studio-muted">
                Audio Clip Gain
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-2xs">
                  <span className="text-studio-muted">Volume</span>
                  <span className="font-mono text-studio-text">
                    {primaryClip.volumeDb > 0 ? `+${primaryClip.volumeDb}` : primaryClip.volumeDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-36}
                  max={6}
                  step={1}
                  value={primaryClip.volumeDb}
                  onChange={(e) =>
                    updateClipProperties(
                      primaryClip.id,
                      { volumeDb: Number(e.target.value) },
                      'Adjust clip volume',
                    )
                  }
                  className="w-full h-1.5 accent-studio-accent cursor-pointer"
                />
              </label>
              <p className="text-2xs text-studio-subtle">
                WaveSurfer waveforms, fades, EQ, compressor, and audio export filters expand in
                Milestone 5.
              </p>
            </div>
          ) : (
            <div className="rounded border border-dashed border-studio-borderStrong bg-studio-bg/50 p-4 text-center space-y-1.5">
              <p className="text-xs font-medium text-studio-text">Clip & Track Audio Controls</p>
              <p className="text-2xs text-studio-muted">
                Select an audio clip to adjust clip gain, or expand audio waveforms and DSP filters
                in Milestone 5.
              </p>
            </div>
          )
        )}

        {inspectorTab === 'effects' && (
          <div className="rounded border border-dashed border-studio-borderStrong bg-studio-bg/50 p-4 text-center space-y-1.5">
            <p className="text-xs font-medium text-studio-text">Modular Effects Stack</p>
            <p className="text-2xs text-studio-muted">
              Color adjustments (Brightness, Contrast, Saturation, Temperature) and filter graphs
              will appear here for selected clips in Milestone 6.
            </p>
          </div>
        )}

        {inspectorTab === 'keyframes' && (
          <div className="rounded border border-dashed border-studio-borderStrong bg-studio-bg/50 p-4 text-center space-y-1.5">
            <p className="text-xs font-medium text-studio-text">Keyframe Interpolation Engine</p>
            <p className="text-2xs text-studio-muted">
              Linear, Ease-In, Ease-Out, and Ease-In/Out keyframe curves activate in Milestone 8.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
