import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

type ButtonVariant = 'default' | 'primary' | 'ghost' | 'subtle' | 'danger';
type ButtonSize = 'xs' | 'sm' | 'md' | 'icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    'bg-studio-elevated border border-studio-border text-studio-text hover:bg-studio-hover hover:border-studio-borderStrong',
  primary:
    'bg-studio-accent border border-blue-500 text-white hover:bg-studio-accentHover shadow-sm',
  ghost:
    'bg-transparent border border-transparent text-studio-muted hover:text-studio-text hover:bg-studio-hover',
  subtle:
    'bg-studio-panel border border-studio-border text-studio-muted hover:text-studio-text hover:bg-studio-elevated',
  danger:
    'bg-red-950/60 border border-red-800/60 text-red-200 hover:bg-red-900/70',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-6 px-2 text-2xs gap-1 rounded',
  sm: 'h-7 px-2.5 text-xs gap-1.5 rounded',
  md: 'h-8 px-3 text-xs gap-1.5 rounded-md',
  icon: 'h-7 w-7 p-0 rounded flex items-center justify-center',
};

export function Button({
  variant = 'default',
  size = 'sm',
  active = false,
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none focus:outline-none focus-visible:ring-1 focus-visible:ring-studio-accent',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        active && 'bg-studio-accentMuted border-studio-accent/60 text-blue-300',
        className,
      )}
      {...props}
    />
  );
}
