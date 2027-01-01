import { Volume2 } from 'lucide-react';
import { useProjectStore } from '@/stores/useProjectStore';
import { cn } from '@/utils/cn';

export function AudioMixerPanel() {
  const project = useProjectStore((s) => s.project);
  const toggleTrackMute = useProjectStore((s) => s.toggleTrackMute);
  const toggleTrackSolo = useProjectStore((s) => s.toggleTrackSolo);
  const setTrackVolumeDb = useProjectStore((s) => s.setTrackVolumeDb);
  const setTrackPan = useProjectStore((s) => s.setTrackPan);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);

  const audioTracks = project.tracks.filter((t) => t.type === 'audio');
  const masterDb = project.settings.masterVolumeDb ?? 0;

  return (
    <div className="space-y-2.5">
      <div className="rounded border border-studio-border bg-studio-elevated/40 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-2xs font-semibold uppercase tracking-wider text-studio-muted flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-studio-accent" />
            Master Output
          </span>
          <span className="text-2xs font-mono text-studio-text">
            {masterDb > 0 ? `+${masterDb}` : masterDb} dB
          </span>
        </div>
        <input
          type="range"
          min={-36}
          max={6}
          step={0.5}
          value={masterDb}
          onChange={(e) => updateProjectSettings({ masterVolumeDb: Number(e.target.value) })}
          className="w-full h-1.5 accent-studio-accent cursor-pointer"
        />
      </div>

      <div className="space-y-2">
        {audioTracks.map((track) => (
          <div
            key={track.id}
            className="rounded border border-studio-border bg-studio-elevated/40 p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-studio-text">{track.name}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleTrackMute(track.id)}
                  className={cn(
                    'w-5 h-5 rounded text-[10px] font-bold',
                    track.muted ? 'bg-red-600 text-white' : 'bg-studio-bg text-studio-muted border border-studio-border',
                  )}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={() => toggleTrackSolo(track.id)}
                  className={cn(
                    'w-5 h-5 rounded text-[10px] font-bold',
                    track.solo ? 'bg-amber-500 text-black' : 'bg-studio-bg text-studio-muted border border-studio-border',
                  )}
                >
                  S
                </button>
                <span className="text-2xs font-mono text-studio-text min-w-[42px] text-right">
                  {track.volumeDb > 0 ? `+${track.volumeDb}` : track.volumeDb} dB
                </span>
              </div>
            </div>

            <label className="block space-y-0.5">
              <span className="text-[10px] text-studio-muted">Gain</span>
              <input
                type="range"
                min={-36}
                max={6}
                step={0.5}
                value={track.volumeDb}
                onChange={(e) => setTrackVolumeDb(track.id, Number(e.target.value))}
                className="w-full h-1.5 accent-emerald-500 cursor-pointer"
              />
            </label>

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] text-studio-muted">
                <span>Balance (L / C / R)</span>
                <span className="font-mono">
                  {track.pan === 0
                    ? 'Center'
                    : track.pan < 0
                      ? `L ${Math.round(Math.abs(track.pan) * 100)}%`
                      : `R ${Math.round(track.pan * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={track.pan}
                onChange={(e) => setTrackPan(track.id, Number(e.target.value))}
                className="w-full h-1.5 accent-studio-accent cursor-pointer"
              />
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}
