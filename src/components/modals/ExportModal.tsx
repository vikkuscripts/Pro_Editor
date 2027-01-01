import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FolderOpen, X, XCircle } from 'lucide-react';
import { EXPORT_PRESETS, type ExportPreset } from '@shared/hardware';
import type { ExportJobConfig } from '@shared/ipc';
import { Button } from '@/components/ui/Button';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { getStudioForgeAPI } from '@/utils/electronBridge';

const RESOLUTION_OPTIONS = [
  { label: '480p (854×480)', width: 854, height: 480 },
  { label: '720p HD (1280×720)', width: 1280, height: 720 },
  { label: '1080p Full HD (1920×1080)', width: 1920, height: 1080 },
  { label: '1440p QHD (2560×1440)', width: 2560, height: 1440 },
  { label: '4K UHD (3840×2160)', width: 3840, height: 2160 },
];

export function ExportModal() {
  const open = useWorkspaceStore((s) => s.exportModalOpen);
  const setOpen = useWorkspaceStore((s) => s.setExportModalOpen);
  const showNotice = useWorkspaceStore((s) => s.showNotice);

  const project = useProjectStore((s) => s.project);
  const capabilities = useSystemStore((s) => s.capabilities);
  const exportProgress = useSystemStore((s) => s.exportProgress);
  const setExportEvent = useSystemStore((s) => s.setExportEvent);

  const [presetId, setPresetId] = useState<string>('standard');
  const [container, setContainer] = useState<ExportJobConfig['container']>('mp4');
  const [videoCodec, setVideoCodec] = useState<'h264' | 'h265' | 'vp9'>('h264');
  const [audioCodec, setAudioCodec] = useState<'aac' | 'mp3' | 'pcm' | 'opus'>('aac');
  const [width, setWidth] = useState(1920);
  const [height, setHeight] = useState(1080);
  const [fps, setFps] = useState(30);
  const [x264Preset, setX264Preset] = useState<ExportJobConfig['preset']>('veryfast');
  const [crf, setCrf] = useState(20);
  const [audioBitrateKbps, setAudioBitrateKbps] = useState(192);
  const [threads, setThreads] = useState(0);
  const [useHardwareAcceleration, setUseHardwareAcceleration] = useState(true);
  const [outputPath, setOutputPath] = useState('');
  const [confirmOverwritePath, setConfirmOverwritePath] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePreset: ExportPreset | undefined = EXPORT_PRESETS.find((p) => p.id === presetId);
  const isAudioOnly = activePreset?.category === 'audio' || ['mp3', 'wav', 'aac'].includes(container);
  const isRunning = exportProgress?.status === 'running' || exportProgress?.status === 'queued';

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setConfirmOverwritePath(null);
  }, [open]);

  if (!open) return null;

  const applyPreset = (id: string) => {
    setPresetId(id);
    const p = EXPORT_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setContainer(p.container);
    if (p.videoCodec) setVideoCodec(p.videoCodec);
    setAudioCodec(p.audioCodec);
    if (p.width && p.height) {
      setWidth(p.width);
      setHeight(p.height);
    }
    if (p.fps) setFps(p.fps);
    if (p.x264Preset) setX264Preset(p.x264Preset);
    if (p.crf !== null) setCrf(p.crf);
    if (p.audioBitrateKbps !== null) setAudioBitrateKbps(p.audioBitrateKbps);
    setOutputPath('');
    setConfirmOverwritePath(null);
  };

  const handleBrowseOutput = async () => {
    const api = getStudioForgeAPI();
    if (!api) return;
    const res = await api.dialogs.selectExportFile({
      defaultName: project.name,
      extension: container,
    });
    if (!res.canceled && res.filePath) {
      setOutputPath(res.filePath);
      setConfirmOverwritePath(null);
      setErrorMsg(null);
    }
  };

  const handleStartExport = async (confirmedOverwrite = false) => {
    const api = getStudioForgeAPI();
    if (!api) {
      setErrorMsg('Export requires the Electron desktop runtime with native FFmpeg.');
      return;
    }

    let chosenPath = outputPath;
    if (!chosenPath) {
      const pick = await api.dialogs.selectExportFile({
        defaultName: project.name,
        extension: container,
      });
      if (pick.canceled || !pick.filePath) return;
      chosenPath = pick.filePath;
      setOutputPath(chosenPath);
    }

    if (!confirmedOverwrite) {
      const exists = await api.export.checkExists(chosenPath);
      if (exists) {
        setConfirmOverwritePath(chosenPath);
        return;
      }
    }

    setConfirmOverwritePath(null);
    setErrorMsg(null);

    const jobId = `exp_${Date.now().toString(36)}`;
    const config: ExportJobConfig = {
      jobId,
      outputPath: chosenPath,
      container,
      videoCodec: isAudioOnly ? null : videoCodec,
      audioCodec,
      width,
      height,
      fps,
      crf,
      audioBitrateKbps,
      preset: x264Preset,
      useHardwareAcceleration,
      threads,
      audioOnly: isAudioOnly,
    };

    const res = await api.export.start(project, config);
    if (!res.started) {
      setErrorMsg(res.error ?? 'Failed to start FFmpeg render.');
    } else {
      showNotice('info', `Started export to ${chosenPath}`);
    }
  };

  const handleCancelExport = async () => {
    const api = getStudioForgeAPI();
    if (!api || !exportProgress) return;
    await api.export.cancel(exportProgress.jobId);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Video or Audio"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-studio-panel border border-studio-borderStrong rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-4 py-3 border-b border-studio-border bg-[#15171c] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-studio-accent" />
            <h2 className="text-sm font-semibold text-studio-text">
              Export Render — Native FFmpeg Engine
            </h2>
          </div>
          <Button size="icon" variant="ghost" disabled={isRunning} onClick={() => setOpen(false)}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {/* Presets */}
          <div className="space-y-1.5">
            <div className="text-2xs font-semibold uppercase tracking-wider text-studio-muted">
              Export Presets
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {EXPORT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={isRunning}
                  onClick={() => applyPreset(p.id)}
                  className={`p-2 rounded border text-left transition-colors ${
                    presetId === p.id
                      ? 'bg-studio-accentMuted border-studio-accent text-white'
                      : 'bg-studio-elevated/40 border-studio-border text-studio-text hover:border-studio-borderStrong'
                  }`}
                >
                  <div className="font-medium text-xs truncate">{p.label}</div>
                  <div className="text-[10px] text-studio-muted truncate">{p.description}</div>
                </button>
              ))}
            </div>
          </div>

          {(height >= 2160 || activePreset?.highMemoryWarning) && !isAudioOnly && (
            <div className="p-2.5 rounded border border-amber-700/60 bg-amber-950/40 text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <strong>4K Memory Advisory:</strong> 2160p export consumes significantly more RAM
                and CPU time on an 8 GB Core i3 computer. Keep other heavy apps closed during render.
              </div>
            </div>
          )}

          {/* Output Format & Encoding Options */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <label className="space-y-1">
              <span className="text-2xs text-studio-muted block">Container</span>
              <select
                disabled={isRunning}
                value={container}
                onChange={(e) => setContainer(e.target.value as ExportJobConfig['container'])}
                className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-studio-text"
              >
                <option value="mp4">MP4</option>
                <option value="mov">MOV</option>
                <option value="mkv">MKV</option>
                <option value="webm">WebM</option>
                <option value="mp3">MP3 (Audio)</option>
                <option value="wav">WAV (PCM Audio)</option>
                <option value="aac">AAC (Audio)</option>
              </select>
            </label>

            {!isAudioOnly && (
              <>
                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Video Codec</span>
                  <select
                    disabled={isRunning}
                    value={videoCodec}
                    onChange={(e) => setVideoCodec(e.target.value as 'h264' | 'h265' | 'vp9')}
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-studio-text"
                  >
                    <option value="h264">H.264 (AVC)</option>
                    <option value="h265">H.265 (HEVC)</option>
                    <option value="vp9">VP9 (WebM)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Resolution</span>
                  <select
                    disabled={isRunning}
                    value={`${width}x${height}`}
                    onChange={(e) => {
                      const [w, h] = e.target.value.split('x').map(Number);
                      setWidth(w);
                      setHeight(h);
                    }}
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-studio-text"
                  >
                    {RESOLUTION_OPTIONS.map((opt) => (
                      <option key={opt.label} value={`${opt.width}x${opt.height}`}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Frame Rate</span>
                  <select
                    disabled={isRunning}
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-studio-text"
                  >
                    <option value={24}>24 FPS</option>
                    <option value={25}>25 FPS</option>
                    <option value={30}>30 FPS</option>
                    <option value={50}>50 FPS</option>
                    <option value={60}>60 FPS</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Speed Preset</span>
                  <select
                    disabled={isRunning}
                    value={x264Preset}
                    onChange={(e) => setX264Preset(e.target.value as ExportJobConfig['preset'])}
                    className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-studio-text"
                  >
                    <option value="ultrafast">Ultrafast (Lowest CPU)</option>
                    <option value="veryfast">Veryfast (Default)</option>
                    <option value="medium">Medium</option>
                    <option value="slow">Slow (Best compression)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-2xs text-studio-muted block">Quality (CRF {crf})</span>
                  <input
                    disabled={isRunning}
                    type="range"
                    min={14}
                    max={30}
                    value={crf}
                    onChange={(e) => setCrf(Number(e.target.value))}
                    className="w-full h-7 accent-studio-accent"
                  />
                </label>
              </>
            )}

            <label className="space-y-1">
              <span className="text-2xs text-studio-muted block">Audio Codec</span>
              <select
                disabled={isRunning}
                value={audioCodec}
                onChange={(e) => setAudioCodec(e.target.value as 'aac' | 'mp3' | 'pcm' | 'opus')}
                className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-studio-text"
              >
                <option value="aac">AAC</option>
                <option value="mp3">MP3</option>
                <option value="pcm">PCM (Lossless)</option>
                <option value="opus">Opus</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-2xs text-studio-muted block">CPU Threads (0 = Auto)</span>
              <input
                disabled={isRunning}
                type="number"
                min={0}
                max={16}
                value={threads}
                onChange={(e) => setThreads(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-7 px-2 rounded bg-studio-bg border border-studio-border text-studio-text font-mono"
              />
            </label>
          </div>

          {!isAudioOnly && (
            <label className="flex items-center justify-between p-2 rounded bg-studio-bg border border-studio-border cursor-pointer">
              <div>
                <div className="font-medium text-studio-text">
                  Use Hardware Acceleration ({capabilities?.qsvEncoderUsable ? 'Intel QSV Ready' : 'CPU libx264 Fallback'})
                </div>
                <div className="text-2xs text-studio-muted">
                  Automatically falls back to software libx264 if QSV cannot encode this filter graph
                </div>
              </div>
              <input
                disabled={isRunning}
                type="checkbox"
                checked={useHardwareAcceleration}
                onChange={(e) => setUseHardwareAcceleration(e.target.checked)}
                className="w-4 h-4 accent-studio-accent"
              />
            </label>
          )}

          {/* Output Path */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={outputPath}
              placeholder="Click Browse or Start Export to choose output location..."
              className="flex-1 h-8 px-2.5 rounded bg-studio-bg border border-studio-border text-xs font-mono text-studio-text"
            />
            <Button disabled={isRunning} variant="default" size="md" onClick={() => void handleBrowseOutput()}>
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Browse...</span>
            </Button>
          </div>

          {confirmOverwritePath && (
            <div className="p-2.5 rounded border border-amber-700/70 bg-amber-950/50 text-amber-100 flex items-center justify-between gap-2">
              <span className="text-xs">
                File already exists at <span className="font-mono">{confirmOverwritePath}</span>. Overwrite?
              </span>
              <div className="flex gap-1.5 shrink-0">
                <Button size="xs" variant="subtle" onClick={() => setConfirmOverwritePath(null)}>
                  Cancel
                </Button>
                <Button size="xs" variant="danger" onClick={() => void handleStartExport(true)}>
                  Overwrite
                </Button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded border border-red-800/70 bg-red-950/60 text-red-200 flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Render Progress */}
          {exportProgress && (
            <div className="rounded border border-studio-border bg-studio-bg p-3 space-y-2">
              <div className="flex items-center justify-between font-mono text-2xs">
                <span className="text-studio-text flex items-center gap-1.5">
                  {exportProgress.status === 'completed' && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  Status: {exportProgress.status.toUpperCase()}
                </span>
                <span className="text-studio-accent">{exportProgress.progressPercent}%</span>
              </div>

              <div className="h-2 rounded-full bg-studio-elevated overflow-hidden">
                <div
                  style={{ width: `${exportProgress.progressPercent}%` }}
                  className={`h-full transition-all ${
                    exportProgress.status === 'failed'
                      ? 'bg-red-500'
                      : exportProgress.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-studio-accent'
                  }`}
                />
              </div>

              <div className="flex flex-wrap justify-between gap-2 text-2xs font-mono text-studio-muted">
                <span>
                  Time: {exportProgress.outTimeSeconds}s / {exportProgress.totalDurationSeconds}s
                </span>
                <span>Speed: {exportProgress.speedMultiplier}× · {exportProgress.fps} fps</span>
                <span>
                  ETA: {exportProgress.etaSeconds !== null ? `${exportProgress.etaSeconds}s` : '--'}
                </span>
              </div>

              {exportProgress.error && (
                <div className="text-2xs text-red-300 font-mono break-all">
                  {exportProgress.error}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-studio-border bg-[#15171c] flex items-center justify-between">
          <Button
            variant="ghost"
            size="sm"
            disabled={isRunning}
            onClick={() => {
              setExportEvent(null);
              setOpen(false);
            }}
          >
            Close
          </Button>
          <div className="flex gap-2">
            {isRunning ? (
              <Button variant="danger" size="sm" onClick={() => void handleCancelExport()}>
                Cancel Render
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => void handleStartExport(false)}>
                <Download className="w-3.5 h-3.5" />
                <span>Start Export</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
