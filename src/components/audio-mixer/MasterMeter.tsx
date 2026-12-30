const DB_TICKS = ['0', '-6', '-12', '-18', '-24', '-36', '-48', '-60'];

export function MasterMeter() {
  return (
    <div
      className="w-11 shrink-0 border-l border-studio-border bg-[#131519] flex flex-col items-center py-2 px-1 select-none"
      title="Master Stereo Peak Meter (dBFS)"
    >
      <span className="text-[9px] font-mono text-studio-muted mb-1">dB</span>
      <div className="flex-1 w-full flex items-stretch justify-center gap-1 min-h-0">
        <div className="flex flex-col justify-between text-[8px] font-mono text-studio-subtle py-0.5 text-right">
          {DB_TICKS.map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <div className="flex gap-0.5 py-0.5">
          <div className="w-2 bg-studio-bg border border-studio-border rounded-sm relative overflow-hidden">
            <div className="absolute inset-x-0 bottom-0 h-0 bg-emerald-500 transition-all" />
          </div>
          <div className="w-2 bg-studio-bg border border-studio-border rounded-sm relative overflow-hidden">
            <div className="absolute inset-x-0 bottom-0 h-0 bg-emerald-500 transition-all" />
          </div>
        </div>
      </div>
      <span className="text-[9px] font-mono text-studio-subtle mt-1">L / R</span>
    </div>
  );
}
