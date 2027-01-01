import { useEffect, useRef } from 'react';
import WaveSurfer from 'wavesurfer.js';

interface WaveSurferPreviewProps {
  peaks: number[];
  durationSeconds: number;
  height?: number;
}

export function WaveSurferPreview({
  peaks,
  durationSeconds,
  height = 56,
}: WaveSurferPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || peaks.length === 0) return;

    const ws = WaveSurfer.create({
      container: el,
      height,
      waveColor: '#34d399',
      progressColor: '#3b82f6',
      cursorColor: 'transparent',
      barWidth: 2,
      barGap: 1,
      barRadius: 1,
      interact: false,
      peaks: [peaks],
      duration: Math.max(0.1, durationSeconds),
    });

    return () => {
      ws.destroy();
    };
  }, [durationSeconds, height, peaks]);

  if (peaks.length === 0) {
    return (
      <div
        style={{ height }}
        className="rounded bg-studio-bg border border-studio-border flex items-center justify-center text-2xs text-studio-subtle"
      >
        Waveform peaks unavailable
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="rounded bg-studio-bg border border-studio-border px-1 overflow-hidden"
    />
  );
}

interface TimelineWaveformCanvasProps {
  peaks: number[];
  widthPx: number;
  heightPx?: number;
  startRatio?: number;
  endRatio?: number;
}

export function TimelineWaveformCanvas({
  peaks,
  widthPx,
  heightPx = 30,
  startRatio = 0,
  endRatio = 1,
}: TimelineWaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || peaks.length === 0 || widthPx < 8) return;

    const w = Math.min(2000, Math.max(8, Math.floor(widthPx)));
    const h = heightPx;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(110, 231, 183, 0.55)';

    const startIdx = Math.max(0, Math.floor(startRatio * peaks.length));
    const endIdx = Math.min(peaks.length, Math.max(startIdx + 1, Math.ceil(endRatio * peaks.length)));
    const sliceLen = endIdx - startIdx;
    const barCount = Math.max(1, Math.floor(w / 2));
    const midY = h / 2;

    for (let b = 0; b < barCount; b += 1) {
      const idx = startIdx + Math.min(sliceLen - 1, Math.floor((b / barCount) * sliceLen));
      const amp = Math.max(0.08, Math.min(1, peaks[idx] ?? 0));
      const barH = Math.max(2, amp * (h - 4));
      ctx.fillRect(b * 2, midY - barH / 2, 1.5, barH);
    }
  }, [endRatio, heightPx, peaks, startRatio, widthPx]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: heightPx }}
      className="block pointer-events-none opacity-85"
    />
  );
}
