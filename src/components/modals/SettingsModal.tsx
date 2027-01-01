import { AlertTriangle, Cpu, FolderArchive, HardDrive, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { HARDWARE_OPTIMIZATION_DEFAULTS, PROXY_PROFILES } from '@shared/hardware';
import { Button } from '@/components/ui/Button';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { promptCollectProjectAssets } from '@/utils/dialogActions';

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsModal() {
  const open = useWorkspaceStore((s) => s.settingsModalOpen);
  const setOpen = useWorkspaceStore((s) => s.setSettingsModalOpen);
  const showNotice = useWorkspaceStore((s) => s.showNotice);

  const project = useProjectStore((s) => s.project);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);

  const isElectron = useSystemStore((s) => s.isElectron);
  const capabilities = useSystemStore((s) => s.capabilities);
  const metrics = useSystemStore((s) => s.metrics);
  const jobs = useSystemStore((s) => s.jobs);
  const cacheInfo = useSystemStore((s) => s.cacheInfo);
  const loadingCapabilities = useSystemStore((s) => s.loadingCapabilities);
  const refreshCapabilities = useSystemStore((s) => s.refreshCapabilities);
  const clearCache = useSystemStore((s) => s.clearCache);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings and Hardware Diagnostics"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-studio-panel border border-studio-borderStrong rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-4 py-3 border-b border-studio-border bg-[#15171c] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-studio-accent" />
            <h2 className="text-sm font-semibold text-studio-text">
              StudioForge Settings, Cache & Hardware Diagnostics
            </h2>
          </div>
          <Button size="icon" variant="ghost" onClick={() => setOpen(false)}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {/* Hardware & FFmpeg Capabilities */}
          <div className="rounded-md border border-studio-border bg-studio-elevated/40 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-studio-text">
                {capabilities?.ffmpegAvailable && capabilities?.ffprobeAvailable ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                )}
                <span>FFmpeg & Intel Integrated Graphics Probe</span>
              </div>
              <Button
                size="xs"
                variant="subtle"
                disabled={!isElectron || loadingCapabilities}
                onClick={() => void refreshCapabilities()}
              >
                <RefreshCw className={`w-3 h-3 ${loadingCapabilities ? 'animate-spin' : ''}`} />
                <span>Re-run Probe</span>
              </Button>
            </div>

            {!isElectron ? (
              <p className="text-studio-muted">
                Running in web-only shell. Launch via Electron to probe native FFmpeg, FFprobe,
                and Intel Quick Sync Video capabilities.
              </p>
            ) : capabilities ? (
              <div className="space-y-2 font-mono text-2xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">FFmpeg Binary</div>
                    <div className="text-studio-text mt-0.5 break-all">
                      {capabilities.ffmpegAvailable
                        ? `v${capabilities.ffmpegVersion} (${capabilities.ffmpegPath})`
                        : 'Not detected'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">FFprobe Binary</div>
                    <div className="text-studio-text mt-0.5 break-all">
                      {capabilities.ffprobeAvailable
                        ? `v${capabilities.ffprobeVersion} (${capabilities.ffprobePath})`
                        : 'Not detected'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Intel QSV Hardware Encode</div>
                    <div className="text-studio-text mt-0.5">
                      {capabilities.qsvEncoderUsable
                        ? 'Available & Verified (h264_qsv)'
                        : capabilities.qsvSupported
                          ? 'Compiled in FFmpeg — driver test fell back to CPU'
                          : 'Unavailable (using software libx264)'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-studio-bg border border-studio-border">
                    <div className="text-studio-muted">Recommended Encoder</div>
                    <div className="text-studio-accent mt-0.5">
                      {capabilities.recommendedEncoderLabel}
                    </div>
                  </div>
                </div>

                {capabilities.probeNotes.length > 0 && (
                  <div className="p-2 rounded bg-studio-bg border border-studio-border space-y-0.5 text-studio-muted">
                    {capabilities.probeNotes.map((note, idx) => (
                      <div key={idx}>• {note}</div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-studio-muted">Checking FFmpeg and FFprobe...</p>
            )}
          </div>

          {/* System Monitor & Disk Cache */}
          <div className="rounded-md border border-studio-border bg-studio-elevated/40 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-studio-text">
                <HardDrive className="w-4 h-4 text-studio-accent" />
                <span>Resource Monitor, Cache & Portability</span>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="xs"
                  variant="subtle"
                  disabled={!isElectron}
                  onClick={() => void promptCollectProjectAssets()}
                >
                  <FolderArchive className="w-3 h-3" />
                  <span>Collect Assets</span>
                </Button>
                <Button
                  size="xs"
                  variant="subtle"
                  disabled={!isElectron}
                  onClick={() => {
                    void clearCache().then(() =>
                      showNotice('success', 'Cleared thumbnail, proxy, and waveform disk caches.'),
                    );
                  }}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear Cache</span>
                </Button>
              </div>
            </div>

            {metrics ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-2xs">
                <div className="p-2 rounded bg-studio-bg border border-studio-border">
                  <div className="text-studio-muted">App RAM (RSS)</div>
                  <div className="text-studio-text mt-0.5">{metrics.processRssMb} MB</div>
                </div>
                <div className="p-2 rounded bg-studio-bg border border-studio-border">
                  <div className="text-studio-muted">System RAM</div>
                  <div className="text-studio-text mt-0.5">
                    {metrics.ramUsagePercent}% ({metrics.freeRamMb} MB free)
                  </div>
                </div>
                <div className="p-2 rounded bg-studio-bg border border-studio-border">
                  <div className="text-studio-muted">CPU Load</div>
                  <div className="text-studio-text mt-0.5">
                    {metrics.cpuLoadPercent}% ({metrics.cpuCores} threads)
                  </div>
                </div>
                <div className="p-2 rounded bg-studio-bg border border-studio-border">
                  <div className="text-studio-muted">Background Queue</div>
                  <div className="text-studio-text mt-0.5">
                    {jobs ? `${jobs.activeJobs.length} active / ${jobs.queuedJobs.length} queued` : 'Idle'}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-studio-muted text-2xs">
                Default limits: max {HARDWARE_OPTIMIZATION_DEFAULTS.maxConcurrentHeavyJobs} heavy
                job at a time, default proxy {PROXY_PROFILES['540p'].width}×
                {PROXY_PROFILES['540p'].height}.
              </p>
            )}

            {cacheInfo && (
              <div className="p-2 rounded bg-studio-bg border border-studio-border font-mono text-2xs text-studio-muted flex flex-wrap justify-between gap-2">
                <span>Thumbnails: {formatMb(cacheInfo.thumbnailsBytes)}</span>
                <span>Proxies: {formatMb(cacheInfo.proxiesBytes)}</span>
                <span>Waveforms: {formatMb(cacheInfo.waveformsBytes)}</span>
                <span className="text-studio-text">Total: {formatMb(cacheInfo.totalBytes)}</span>
              </div>
            )}

            <label className="flex items-center justify-between p-2 rounded bg-studio-bg border border-studio-border cursor-pointer">
              <div>
                <div className="text-xs font-medium text-studio-text">
                  Hardware Acceleration (Intel QSV / D3D11VA when verified)
                </div>
                <div className="text-2xs text-studio-muted">
                  Automatically falls back to software libx264 (veryfast) if incompatible
                </div>
              </div>
              <input
                type="checkbox"
                checked={project.settings.hardwareAcceleration}
                onChange={(e) =>
                  updateProjectSettings({ hardwareAcceleration: e.target.checked })
                }
                className="w-4 h-4 accent-studio-accent"
              />
            </label>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-studio-border bg-[#15171c] flex justify-end">
          <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
