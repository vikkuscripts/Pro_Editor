import { useRef, type PointerEvent } from 'react';
import { cn } from '@/utils/cn';

interface SplitResizerProps {
  orientation: 'vertical' | 'horizontal';
  onDelta: (delta: number) => void;
  className?: string;
}

export function SplitResizer({ orientation, onDelta, className }: SplitResizerProps) {
  const lastPosRef = useRef<number | null>(null);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    lastPosRef.current = orientation === 'vertical' ? e.clientX : e.clientY;
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (lastPosRef.current === null) return;
    const current = orientation === 'vertical' ? e.clientX : e.clientY;
    const delta = current - lastPosRef.current;
    if (delta !== 0) {
      lastPosRef.current = current;
      onDelta(delta);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (lastPosRef.current !== null) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      lastPosRef.current = null;
    }
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={cn(
        'shrink-0 bg-studio-border transition-colors hover:bg-studio-accent active:bg-studio-accent z-10',
        orientation === 'vertical' ? 'w-[3px] cursor-col-resize' : 'h-[3px] cursor-row-resize',
        className,
      )}
    />
  );
}
