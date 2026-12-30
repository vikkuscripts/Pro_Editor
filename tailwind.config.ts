import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        studio: {
          bg: '#121316',
          panel: '#181a1f',
          elevated: '#1f2229',
          hover: '#262a33',
          border: '#2b2f3a',
          borderStrong: '#383e4d',
          text: '#e6e9ef',
          muted: '#949ba8',
          subtle: '#656c7a',
          accent: '#3b82f6',
          accentHover: '#2563eb',
          accentMuted: 'rgba(59, 130, 246, 0.16)',
          success: '#22c55e',
          warning: '#f59e0b',
          danger: '#ef4444',
          videoClip: '#255086',
          audioClip: '#1d6b57',
          imageClip: '#6d3f8f',
          textClip: '#8c4b27',
        },
      },
      fontFamily: {
        sans: ['"Inter"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['10px', { lineHeight: '14px' }],
        xs: ['11px', { lineHeight: '16px' }],
        sm: ['12px', { lineHeight: '18px' }],
      },
    },
  },
  plugins: [],
};

export default config;
