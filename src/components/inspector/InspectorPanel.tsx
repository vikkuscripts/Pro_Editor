import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Diamond,
  FileText,
  FolderOpen,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { AspectRatioId, PreviewQualityId, ProxyProfileId } from '@shared/hardware';
import type { ClipTransition, KeyframeEasing, TextOverlayConfig } from '@shared/project';
import { AudioMixerPanel } from '@/components/audio-mixer/AudioMixerPanel';
import { WaveSurferPreview } from '@/components/audio-mixer/WaveformStrip';
import { Button } from '@/components/ui/Button';
import { EFFECT_DEFINITIONS } from '@/engine/effects/effectRegistry';
import { TRANSITION_DEFINITIONS } from '@/engine/transitions/transitionRegistry';
import { useProjectStore } from '@/stores/useProjectStore';
import { useWorkspaceStore, type InspectorTab } from '@/stores/useWorkspaceStore';
import { promptExportSrt, promptImportSrt } from '@/utils/dialogActions';
import { getStudioForgeAPI } from '@/utils/electronBridge';
import { framesToTimecode } from '@/utils/timecode';
import { cn } from '@/utils/cn';

const TABS: Array<{ id: InspectorTab; label: string; icon: typeof Sliders }> = [
  { id: 'properties', label: 'Properties', icon: Sliders },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'audio', label: 'Audio', icon: Volume2 },
  { id: 'keyframes', label: 'Keyframes', icon: Diamond },
  { id: 'mixer', label: 'Mixer', icon: SlidersHorizontal },
];

const ASPECT_RESOLUTIONS: Record<Exclude<AspectRatioId, 'custom'>, { w: number; h: number }> = {
  '16:9': { w: 1920, h: 1080 },
  '9:16': { w: 1080, h: 1920 },
  '1:1': { w: 1080, h: 1080 },
  '4:3': { w: 1440, h: 1080 },
};

const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4];
const KEYFRAME_PROPS = [
  { key: 'x', label: 'Position X', defaultVal: 0 },
  { key: 'y', label: 'Position Y', defaultVal: 0 },
  { key: 'scaleX', label: 'Scale X', defaultVal: 1 },
  { key: 'scaleY', label: 'Scale Y', defaultVal: 1 },
  { key: 'rotation', label: 'Rotation', defaultVal: 0 },
  { key: 'opacity', label: 'Opacity', defaultVal: 1 },
  { key: 'volumeDb', label: 'Volume (dB)', defaultVal: 0 },
];

export function InspectorPanel() {
  const project = useProjectStore((s) => s.project);
  const waveforms = useProjectStore((s) => s.waveforms);
  const playheadFrame = useProjectStore((s) => s.playheadFrame);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const selectedClipIds = useProjectStore((s) => s.selectedClipIds);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const updateClipProperties = useProjectStore((s) => s.updateClipProperties);
  const trimClipRight = useProjectStore((s) => s.trimClipRight);
  const extractAudioFromClip = useProjectStore((s) => s.extractAudioFromClip);
  const addEffectToClip = useProjectStore((s) => s.addEffectToClip);
  const toggleClipEffect = useProjectStore((s) => s.toggleClipEffect);
  const updateClipEffectParam = useProjectStore((s) => s.updateClipEffectParam);
  const moveClipEffect = useProjectStore((s) => s.moveClipEffect);
  const removeClipEffect = useProjectStore((s) => s.removeClipEffect);
  const setClipTransition = useProjectStore((s) => s.setClipTransition);
  const upsertClipKeyframe = useProjectStore((s) => s.upsertClipKeyframe);
  const removeClipKeyframe = useProjectStore((s) => s.removeClipKeyframe);
  const applyKenBurnsToClip = useProjectStore((s) => s.applyKenBurnsToClip);

  const inspectorTab = useWorkspaceStore((s) => s.inspectorTab);
  const setInspectorTab = useWorkspaceStore((s) => s.setInspectorTab);

  const [selectedKfProp, setSelectedKfProp] = useState('x');
  const [selectedKfValue, setSelectedKfValue] = useState(0);
  const [selectedKfEasing, setSelectedKfEasing] = useState<KeyframeEasing>('ease-in-out');

  const selectedTrack = project.tracks.find((t) => t.id === selectedTrackId) ?? null;
  const primaryClip =
    selectedClipIds.length > 0
      ? project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipIds[0]) ?? null
      : null;

  const isAudioClip = primaryClip?.type === 'audio';
  const availableEffects = EFFECT_DEFINITIONS.filter((def) =>
    isAudioClip ? def.target === 'audio' : def.target === 'video',
  );

  const updateTextConfig = (patch: Partial<TextOverlayConfig>) => {
    if (!primaryClip || !primaryClip.textConfig) return;
    updateClipProperties(
      primaryClip.id,
      { textConfig: { ...primaryClip.textConfig, ...patch } },
      'Edit text overlay',
    );
  };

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
                'flex-1 h-6 rounded px-1 text-2xs font-medium flex items-center justify-center gap-1 transition-colors',
                active
                  ? 'bg-studio-elevated text-studio-text border border-studio-borderStrong'
                  : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover/60',
              )}
            >
              <Icon className="w-3 h-3 shrink-0" />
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
                    Clip Timing & Controls
                  </span>
                  <span className="text-2xs font-mono uppercase text-studio-accent">
                    {primaryClip.type}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-2xs font-mono">
                  <div className="p-1.5 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Start</div>
                    <div className="text-studio-text">
                      {framesToTimecode(primaryClip.startFrame, project.settings.fps)}
                    </div>
                  </div>
                  <div className="p-1.5 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Duration</div>
                    <div className="text-studio-text">
                      {framesToTimecode(primaryClip.durationFrames, project.settings.fps)}
                    </div>
                  </div>
                </div>

                {primaryClip.type === 'text' && primaryClip.textConfig && (
                  <div className="space-y-2 pt-1 border-t border-studio-border">
                    <div className="flex items-center justify-between">
                      <span className="text-2xs font-semibold uppercase tracking-wider text-studio-muted">
                        Text & Subtitle
                      </span>
                      <div className="flex gap-1">
                        <Button size="xs" variant="subtle" onClick={() => void promptImportSrt()}>
                          <FileText className="w-3 h-3" />
                          <span>Import SRT</span>
                        </Button>
                        <Button size="xs" variant="subtle" onClick={() => void promptExportSrt()}>
                          <span>Export SRT</span>
                        </Button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={primaryClip.textConfig.text}
                      onChange={(e) => updateTextConfig({ text: e.target.value })}
                      className="w-full p-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text focus:outline-none focus:border-studio-accent"
                    />

                    <div className="grid grid-cols-2 gap-1.5 text-xs">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-studio-muted">Font</span>
                        <select
                          value={primaryClip.textConfig.fontFamily}
                          onChange={(e) => updateTextConfig({ fontFamily: e.target.value })}
                          className="w-full h-7 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs text-studio-text"
                        >
                          <option value="Segoe UI">Segoe UI</option>
                          <option value="Arial">Arial</option>
                          <option value="Georgia">Georgia</option>
                          <option value="Consolas">Consolas</option>
                          <option value="Impact">Impact</option>
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-studio-muted">Size</span>
                        <input
                          type="number"
                          min={14}
                          max={160}
                          value={primaryClip.textConfig.fontSize}
                          onChange={(e) =>
                            updateTextConfig({ fontSize: Math.max(14, Number(e.target.value) || 32) })
                          }
                          className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-2xs text-studio-text font-mono"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-studio-muted">Text Color</span>
                        <input
                          type="color"
                          value={primaryClip.textConfig.color}
                          onChange={(e) => updateTextConfig({ color: e.target.value })}
                          className="w-full h-7 p-0.5 rounded bg-studio-bg border border-studio-border"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-studio-muted">Animation</span>
                        <select
                          value={primaryClip.textConfig.animation}
                          onChange={(e) =>
                            updateTextConfig({
                              animation: e.target.value as TextOverlayConfig['animation'],
                            })
                          }
                          className="w-full h-7 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs text-studio-text"
                        >
                          <option value="none">None</option>
                          <option value="fade">Fade In</option>
                          <option value="slide-up">Slide Up</option>
                          <option value="zoom">Zoom In</option>
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                {(primaryClip.type === 'image' || primaryClip.type === 'text') && (
                  <label className="block space-y-1">
                    <span className="text-2xs text-studio-muted block">Duration (seconds)</span>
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
                        trimClipRight(
                          primaryClip.id,
                          primaryClip.startFrame + Math.round(sec * project.settings.fps),
                        );
                      }}
                      className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text font-mono"
                    />
                  </label>
                )}

                {primaryClip.type !== 'text' && (
                  <div className="space-y-1.5">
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
                    <div className="flex items-center gap-2 pt-1">
                      <label className="flex items-center gap-1.5 text-2xs text-studio-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={primaryClip.reverse}
                          onChange={(e) =>
                            updateClipProperties(primaryClip.id, { reverse: e.target.checked }, 'Toggle reverse')
                          }
                          className="accent-studio-accent"
                        />
                        <span>Reverse</span>
                      </label>
                      {primaryClip.type === 'video' && (
                        <Button
                          size="xs"
                          variant="subtle"
                          onClick={() => extractAudioFromClip(primaryClip.id)}
                        >
                          Detach Audio
                        </Button>
                      )}
                      {primaryClip.type === 'image' && (
                        <Button
                          size="xs"
                          variant="subtle"
                          onClick={() => applyKenBurnsToClip(primaryClip.id)}
                        >
                          Ken Burns
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                {primaryClip.type !== 'audio' && (
                  <div className="space-y-2 pt-2 border-t border-studio-border">
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-studio-muted">Position X</span>
                        <input
                          type="number"
                          value={primaryClip.transform.x}
                          onChange={(e) =>
                            updateClipProperties(
                              primaryClip.id,
                              { transform: { ...primaryClip.transform, x: Number(e.target.value) || 0 } },
                              'Move clip X',
                            )
                          }
                          className="w-full h-6 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs font-mono text-studio-text"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-studio-muted">Position Y</span>
                        <input
                          type="number"
                          value={primaryClip.transform.y}
                          onChange={(e) =>
                            updateClipProperties(
                              primaryClip.id,
                              { transform: { ...primaryClip.transform, y: Number(e.target.value) || 0 } },
                              'Move clip Y',
                            )
                          }
                          className="w-full h-6 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs font-mono text-studio-text"
                        />
                      </label>
                    </div>

                    <label className="block space-y-0.5">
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
                            { transform: { ...primaryClip.transform, scaleX: scale, scaleY: scale } },
                            'Scale clip',
                          );
                        }}
                        className="w-full h-1.5 accent-studio-accent cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-0.5">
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
                            { transform: { ...primaryClip.transform, rotation: Number(e.target.value) } },
                            'Rotate clip',
                          )
                        }
                        className="w-full h-1.5 accent-studio-accent cursor-pointer"
                      />
                    </label>

                    <label className="block space-y-0.5">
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
                            { transform: { ...primaryClip.transform, opacity: Number(e.target.value) } },
                            'Clip opacity',
                          )
                        }
                        className="w-full h-1.5 accent-studio-accent cursor-pointer"
                      />
                    </label>

                    <div className="flex gap-2">
                      <Button
                        size="xs"
                        variant="subtle"
                        active={primaryClip.transform.flipHorizontal}
                        onClick={() =>
                          updateClipProperties(
                            primaryClip.id,
                            {
                              transform: {
                                ...primaryClip.transform,
                                flipHorizontal: !primaryClip.transform.flipHorizontal,
                              },
                            },
                            'Flip horizontal',
                          )
                        }
                      >
                        Flip H
                      </Button>
                      <Button
                        size="xs"
                        variant="subtle"
                        active={primaryClip.transform.flipVertical}
                        onClick={() =>
                          updateClipProperties(
                            primaryClip.id,
                            {
                              transform: {
                                ...primaryClip.transform,
                                flipVertical: !primaryClip.transform.flipVertical,
                              },
                            },
                            'Flip vertical',
                          )
                        }
                      >
                        Flip V
                      </Button>
                    </div>

                    {/* Crop */}
                    <div className="grid grid-cols-4 gap-1 pt-1">
                      {(['top', 'right', 'bottom', 'left'] as const).map((edge) => (
                        <label key={edge} className="space-y-0.5">
                          <span className="text-[9px] uppercase text-studio-muted block">{edge} %</span>
                          <input
                            type="number"
                            min={0}
                            max={45}
                            value={primaryClip.crop[edge]}
                            onChange={(e) =>
                              updateClipProperties(
                                primaryClip.id,
                                {
                                  crop: {
                                    ...primaryClip.crop,
                                    [edge]: Math.max(0, Math.min(45, Number(e.target.value) || 0)),
                                  },
                                },
                                `Crop ${edge}`,
                              )
                            }
                            className="w-full h-6 px-1 rounded bg-studio-bg border border-studio-border text-[10px] font-mono text-studio-text"
                          />
                        </label>
                      ))}
                    </div>

                    {/* Transitions In / Out */}
                    <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-studio-border">
                      {(['in', 'out'] as const).map((edge) => {
                        const current = edge === 'in' ? primaryClip.transitionIn : primaryClip.transitionOut;
                        return (
                          <label key={edge} className="space-y-0.5">
                            <span className="text-[10px] text-studio-muted uppercase">
                              Transition {edge}
                            </span>
                            <select
                              value={current?.type ?? ''}
                              onChange={(e) => {
                                const val = e.target.value as ClipTransition['type'] | '';
                                if (!val) {
                                  setClipTransition(primaryClip.id, edge, null);
                                  return;
                                }
                                setClipTransition(primaryClip.id, edge, {
                                  id: `tr_${edge}_${Date.now().toString(36)}`,
                                  type: val,
                                  durationFrames: 15,
                                  direction: 'left',
                                });
                              }}
                              className="w-full h-7 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs text-studio-text"
                            >
                              <option value="">None</option>
                              {TRANSITION_DEFINITIONS.map((t) => (
                                <option key={t.type} value={t.type}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded border border-studio-border bg-studio-bg/50 p-2.5 text-2xs text-studio-muted">
                Click any timeline clip to inspect or adjust its timing, text, transform, crop,
                transitions, and speed.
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

        {inspectorTab === 'effects' && (
          <div className="space-y-2.5">
            {!primaryClip ? (
              <div className="rounded border border-dashed border-studio-borderStrong bg-studio-bg/50 p-4 text-center space-y-1.5">
                <p className="text-xs font-medium text-studio-text">Modular Effects Stack</p>
                <p className="text-2xs text-studio-muted">
                  Select a video, image, or audio clip on the timeline to add color grading, blur,
                  chroma key, LUTs, or audio filters.
                </p>
              </div>
            ) : (
              <>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) addEffectToClip(primaryClip.id, e.target.value);
                  }}
                  className="w-full h-8 px-2 rounded bg-studio-bg border border-studio-border text-xs text-studio-text"
                >
                  <option value="">+ Add Effect to {primaryClip.name}...</option>
                  {availableEffects.map((def) => (
                    <option key={def.id} value={def.id}>
                      {def.name}
                    </option>
                  ))}
                </select>

                {primaryClip.effects.length === 0 ? (
                  <p className="text-2xs text-studio-subtle text-center py-4">
                    No effects applied yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {primaryClip.effects.map((fx, idx) => (
                      <div
                        key={fx.id}
                        className="rounded border border-studio-border bg-studio-elevated/40 p-2 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <label className="flex items-center gap-1.5 text-xs font-medium text-studio-text min-w-0">
                            <input
                              type="checkbox"
                              checked={fx.enabled}
                              onChange={() => toggleClipEffect(primaryClip.id, fx.id)}
                              className="accent-studio-accent"
                            />
                            <span className="truncate">{fx.name}</span>
                          </label>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <Button
                              size="icon"
                              variant="ghost"
                              disabled={idx === 0}
                              onClick={() => moveClipEffect(primaryClip.id, fx.id, -1)}
                              className="w-5 h-5"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              disabled={idx === primaryClip.effects.length - 1}
                              onClick={() => moveClipEffect(primaryClip.id, fx.id, 1)}
                              className="w-5 h-5"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => removeClipEffect(primaryClip.id, fx.id)}
                              className="w-5 h-5 text-red-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>

                        {Object.entries(fx.params).map(([key, param]) => {
                          if (fx.definitionId === 'lut3d' && key === 'filePath') {
                            return (
                              <div key={key} className="flex items-center gap-1.5">
                                <input
                                  readOnly
                                  value={String(param.value || '')}
                                  placeholder="No .cube LUT chosen"
                                  className="flex-1 h-6 px-1.5 rounded bg-studio-bg border border-studio-border text-[10px] font-mono"
                                />
                                <Button
                                  size="xs"
                                  variant="subtle"
                                  onClick={async () => {
                                    const api = getStudioForgeAPI();
                                    if (!api) return;
                                    const res = await api.dialogs.openLut();
                                    if (!res.canceled && res.filePaths[0]) {
                                      updateClipEffectParam(
                                        primaryClip.id,
                                        fx.id,
                                        key,
                                        res.filePaths[0],
                                      );
                                    }
                                  }}
                                >
                                  <FolderOpen className="w-3 h-3" />
                                </Button>
                              </div>
                            );
                          }

                          if (typeof param.value === 'string') {
                            return (
                              <label key={key} className="flex items-center justify-between text-2xs">
                                <span className="text-studio-muted capitalize">{key}</span>
                                <input
                                  type="color"
                                  value={param.value}
                                  onChange={(e) =>
                                    updateClipEffectParam(primaryClip.id, fx.id, key, e.target.value)
                                  }
                                  className="h-6 w-12 bg-studio-bg border border-studio-border rounded"
                                />
                              </label>
                            );
                          }

                          if (typeof param.value === 'number') {
                            return (
                              <label key={key} className="block space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-studio-muted capitalize">{key}</span>
                                  <span className="font-mono text-studio-text">{param.value}</span>
                                </div>
                                <input
                                  type="range"
                                  min={param.min ?? -1}
                                  max={param.max ?? 1}
                                  step={param.step ?? 0.05}
                                  value={param.value}
                                  onChange={(e) =>
                                    updateClipEffectParam(
                                      primaryClip.id,
                                      fx.id,
                                      key,
                                      Number(e.target.value),
                                    )
                                  }
                                  className="w-full h-1.5 accent-studio-accent cursor-pointer"
                                />
                              </label>
                            );
                          }
                          return null;
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {inspectorTab === 'audio' && (
          primaryClip && isAudioClip ? (
            <div className="space-y-2.5">
              <WaveSurferPreview
                peaks={waveforms[primaryClip.assetId]?.peaks ?? []}
                durationSeconds={primaryClip.durationFrames / Math.max(1, project.settings.fps)}
              />

              <div className="rounded border border-studio-border bg-studio-elevated/40 p-2.5 space-y-2">
                <label className="block space-y-1">
                  <div className="flex justify-between text-2xs">
                    <span className="text-studio-muted">Clip Volume</span>
                    <span className="font-mono text-studio-text">
                      {primaryClip.volumeDb > 0 ? `+${primaryClip.volumeDb}` : primaryClip.volumeDb} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-36}
                    max={6}
                    step={0.5}
                    value={primaryClip.volumeDb}
                    onChange={(e) =>
                      updateClipProperties(
                        primaryClip.id,
                        { volumeDb: Number(e.target.value) },
                        'Adjust clip volume',
                      )
                    }
                    className="w-full h-1.5 accent-emerald-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-2xs">
                    <span className="text-studio-muted">Stereo Pan</span>
                    <span className="font-mono text-studio-text">
                      {primaryClip.pan === 0 ? 'Center' : primaryClip.pan}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={primaryClip.pan}
                    onChange={(e) =>
                      updateClipProperties(
                        primaryClip.id,
                        { pan: Number(e.target.value) },
                        'Adjust clip pan',
                      )
                    }
                    className="w-full h-1.5 accent-studio-accent cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-studio-muted">Fade In (frames)</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.floor(primaryClip.durationFrames / 2)}
                      value={primaryClip.fadeInFrames}
                      onChange={(e) =>
                        updateClipProperties(
                          primaryClip.id,
                          { fadeInFrames: Math.max(0, Number(e.target.value) || 0) },
                          'Adjust audio fade in',
                        )
                      }
                      className="w-full h-6 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs font-mono"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-studio-muted">Fade Out (frames)</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.floor(primaryClip.durationFrames / 2)}
                      value={primaryClip.fadeOutFrames}
                      onChange={(e) =>
                        updateClipProperties(
                          primaryClip.id,
                          { fadeOutFrames: Math.max(0, Number(e.target.value) || 0) },
                          'Adjust audio fade out',
                        )
                      }
                      className="w-full h-6 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs font-mono"
                    />
                  </label>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded border border-dashed border-studio-borderStrong bg-studio-bg/50 p-4 text-center space-y-1.5">
              <p className="text-xs font-medium text-studio-text">Clip & Track Audio Controls</p>
              <p className="text-2xs text-studio-muted">
                Select an audio clip on the timeline to inspect its WaveSurfer waveform, gain,
                pan, and fade-in/out envelopes.
              </p>
            </div>
          )
        )}

        {inspectorTab === 'keyframes' && (
          !primaryClip ? (
            <div className="rounded border border-dashed border-studio-borderStrong bg-studio-bg/50 p-4 text-center space-y-1.5">
              <p className="text-xs font-medium text-studio-text">Keyframe Interpolation Engine</p>
              <p className="text-2xs text-studio-muted">
                Select a timeline clip to add Linear, Ease-In, Ease-Out, or Ease-In/Out keyframes
                for Position, Scale, Rotation, Opacity, or Volume.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded border border-studio-border bg-studio-elevated/40 p-2.5 space-y-2">
                <div className="text-2xs font-semibold uppercase tracking-wider text-studio-muted">
                  Add Keyframe @ Frame {Math.max(0, playheadFrame - primaryClip.startFrame)}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={selectedKfProp}
                    onChange={(e) => setSelectedKfProp(e.target.value)}
                    className="h-7 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs"
                  >
                    {KEYFRAME_PROPS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedKfEasing}
                    onChange={(e) => setSelectedKfEasing(e.target.value as KeyframeEasing)}
                    className="h-7 px-1.5 rounded bg-studio-bg border border-studio-border text-2xs"
                  >
                    <option value="linear">Linear</option>
                    <option value="ease-in">Ease In</option>
                    <option value="ease-out">Ease Out</option>
                    <option value="ease-in-out">Ease In/Out</option>
                  </select>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step={0.1}
                    value={selectedKfValue}
                    onChange={(e) => setSelectedKfValue(Number(e.target.value) || 0)}
                    className="flex-1 h-7 px-2 rounded bg-studio-bg border border-studio-border text-2xs font-mono"
                  />
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      const localFrame = Math.max(
                        0,
                        Math.min(primaryClip.durationFrames - 1, playheadFrame - primaryClip.startFrame),
                      );
                      upsertClipKeyframe(
                        primaryClip.id,
                        selectedKfProp,
                        localFrame,
                        selectedKfValue,
                        selectedKfEasing,
                      );
                    }}
                  >
                    Set Keyframe
                  </Button>
                </div>
                {primaryClip.type === 'image' && (
                  <Button
                    size="xs"
                    variant="subtle"
                    onClick={() => applyKenBurnsToClip(primaryClip.id)}
                    className="w-full"
                  >
                    Apply Ken Burns Animated Pan & Zoom
                  </Button>
                )}
              </div>

              <div className="space-y-1.5">
                {primaryClip.keyframes.length === 0 ? (
                  <p className="text-2xs text-studio-subtle text-center py-2">
                    No keyframes on this clip.
                  </p>
                ) : (
                  primaryClip.keyframes.map((track) => (
                    <div
                      key={track.property}
                      className="rounded border border-studio-border bg-studio-bg/60 p-2 space-y-1"
                    >
                      <div className="text-2xs font-semibold text-studio-accent">
                        {track.property}
                      </div>
                      {track.points.map((pt) => (
                        <div
                          key={pt.id}
                          className="flex items-center justify-between text-2xs font-mono text-studio-muted"
                        >
                          <span>
                            f{pt.frame} → {pt.value} ({pt.easing})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              removeClipKeyframe(primaryClip.id, track.property, pt.id)
                            }
                            className="text-studio-subtle hover:text-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </div>
          )
        )}

        {inspectorTab === 'mixer' && <AudioMixerPanel />}
      </div>
    </aside>
  );
}
