import type { EffectInstance, EffectParameter } from '@shared/project';

export interface EffectParamSchema {
  key: string;
  label: string;
  type: 'number' | 'color' | 'file';
  defaultValue: number | string;
  min?: number;
  max?: number;
  step?: number;
}

export interface EffectDefinition {
  id: string;
  name: string;
  target: 'video' | 'audio';
  category: EffectInstance['category'];
  description: string;
  params: EffectParamSchema[];
}

export const EFFECT_DEFINITIONS: EffectDefinition[] = [
  {
    id: 'brightness-contrast',
    name: 'Color Grade (Brightness / Contrast / Sat)',
    target: 'video',
    category: 'color',
    description: 'Adjust brightness, contrast, saturation, and gamma',
    params: [
      { key: 'brightness', label: 'Brightness', type: 'number', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { key: 'contrast', label: 'Contrast', type: 'number', defaultValue: 1, min: 0.3, max: 2.2, step: 0.05 },
      { key: 'saturation', label: 'Saturation', type: 'number', defaultValue: 1, min: 0, max: 2.5, step: 0.05 },
      { key: 'gamma', label: 'Gamma', type: 'number', defaultValue: 1, min: 0.4, max: 2.2, step: 0.05 },
    ],
  },
  {
    id: 'exposure',
    name: 'Exposure',
    target: 'video',
    category: 'color',
    description: 'Adjust overall exposure stops',
    params: [{ key: 'exposure', label: 'Exposure EV', type: 'number', defaultValue: 0, min: -2, max: 2, step: 0.1 }],
  },
  {
    id: 'temperature',
    name: 'White Balance / Temperature',
    target: 'video',
    category: 'color',
    description: 'Warm/cool temperature and green/magenta tint',
    params: [
      { key: 'temperature', label: 'Temperature', type: 'number', defaultValue: 0, min: -1, max: 1, step: 0.05 },
      { key: 'tint', label: 'Tint', type: 'number', defaultValue: 0, min: -1, max: 1, step: 0.05 },
    ],
  },
  {
    id: 'gaussian-blur',
    name: 'Gaussian Blur',
    target: 'video',
    category: 'blur',
    description: 'Softens image detail',
    params: [{ key: 'radius', label: 'Sigma Radius', type: 'number', defaultValue: 4, min: 0.5, max: 24, step: 0.5 }],
  },
  {
    id: 'sharpen',
    name: 'Sharpen',
    target: 'video',
    category: 'blur',
    description: 'Enhances edge crispness',
    params: [{ key: 'amount', label: 'Amount', type: 'number', defaultValue: 1, min: 0, max: 3, step: 0.1 }],
  },
  {
    id: 'vignette',
    name: 'Vignette',
    target: 'video',
    category: 'stylize',
    description: 'Darkens frame corners cinematically',
    params: [{ key: 'strength', label: 'Angle Strength', type: 'number', defaultValue: 0.6, min: 0.2, max: 1.4, step: 0.05 }],
  },
  {
    id: 'grayscale',
    name: 'Black & White (Grayscale)',
    target: 'video',
    category: 'color',
    description: 'Removes chroma saturation',
    params: [],
  },
  {
    id: 'sepia',
    name: 'Sepia Vintage',
    target: 'video',
    category: 'stylize',
    description: 'Warm vintage monochrome tone',
    params: [],
  },
  {
    id: 'film-grain',
    name: 'Film Grain / Noise',
    target: 'video',
    category: 'creative',
    description: 'Adds subtle analog film grain texture',
    params: [{ key: 'strength', label: 'Grain Strength', type: 'number', defaultValue: 12, min: 1, max: 50, step: 1 }],
  },
  {
    id: 'pixelate',
    name: 'Pixelation Mosaic',
    target: 'video',
    category: 'creative',
    description: 'Stylized retro pixel mosaic',
    params: [{ key: 'blockSize', label: 'Block Size', type: 'number', defaultValue: 8, min: 2, max: 28, step: 1 }],
  },
  {
    id: 'rgb-split',
    name: 'RGB Split / Chromatic Shift',
    target: 'video',
    category: 'creative',
    description: 'Horizontal red/blue channel glitch offset',
    params: [{ key: 'shift', label: 'Pixel Offset', type: 'number', defaultValue: 5, min: 1, max: 20, step: 1 }],
  },
  {
    id: 'chromakey',
    name: 'Chroma Key (Green Screen)',
    target: 'video',
    category: 'advanced',
    description: 'Key out solid green/blue screen background',
    params: [
      { key: 'color', label: 'Key Color', type: 'color', defaultValue: '#00ff00' },
      { key: 'similarity', label: 'Similarity', type: 'number', defaultValue: 0.18, min: 0.02, max: 0.55, step: 0.02 },
      { key: 'blend', label: 'Edge Blend', type: 'number', defaultValue: 0.08, min: 0, max: 0.35, step: 0.02 },
    ],
  },
  {
    id: 'lut3d',
    name: '3D Color LUT (.cube)',
    target: 'video',
    category: 'advanced',
    description: 'Applies a local .cube or .3dl color lookup table on export',
    params: [{ key: 'filePath', label: 'LUT File', type: 'file', defaultValue: '' }],
  },
  // Audio effects
  {
    id: 'eq-3band',
    name: 'Bass & Treble EQ',
    target: 'audio',
    category: 'audio',
    description: 'Boost or cut low and high frequencies',
    params: [
      { key: 'bass', label: 'Bass (dB)', type: 'number', defaultValue: 0, min: -15, max: 15, step: 1 },
      { key: 'treble', label: 'Treble (dB)', type: 'number', defaultValue: 0, min: -15, max: 15, step: 1 },
    ],
  },
  {
    id: 'highpass',
    name: 'High-Pass Filter',
    target: 'audio',
    category: 'audio',
    description: 'Removes low-end rumble below cutoff',
    params: [{ key: 'frequency', label: 'Cutoff (Hz)', type: 'number', defaultValue: 100, min: 20, max: 1000, step: 10 }],
  },
  {
    id: 'lowpass',
    name: 'Low-Pass Filter',
    target: 'audio',
    category: 'audio',
    description: 'Softens high frequencies above cutoff',
    params: [{ key: 'frequency', label: 'Cutoff (Hz)', type: 'number', defaultValue: 8000, min: 500, max: 18000, step: 250 }],
  },
  {
    id: 'compressor',
    name: 'Dynamics Compressor',
    target: 'audio',
    category: 'audio',
    description: 'Evens out vocal and music dynamics',
    params: [
      { key: 'threshold', label: 'Threshold (dB)', type: 'number', defaultValue: -18, min: -40, max: 0, step: 1 },
      { key: 'ratio', label: 'Ratio', type: 'number', defaultValue: 4, min: 1.5, max: 16, step: 0.5 },
    ],
  },
  {
    id: 'noise-gate',
    name: 'Noise Gate',
    target: 'audio',
    category: 'audio',
    description: 'Attenuates quiet background noise',
    params: [{ key: 'threshold', label: 'Threshold (dB)', type: 'number', defaultValue: -40, min: -60, max: -10, step: 1 }],
  },
  {
    id: 'echo',
    name: 'Echo / Delay',
    target: 'audio',
    category: 'audio',
    description: 'Adds rhythmic delay echo',
    params: [
      { key: 'delayMs', label: 'Delay (ms)', type: 'number', defaultValue: 220, min: 50, max: 900, step: 10 },
      { key: 'decay', label: 'Decay', type: 'number', defaultValue: 0.35, min: 0.1, max: 0.8, step: 0.05 },
    ],
  },
  {
    id: 'normalize',
    name: 'Loudness Normalize (-16 LUFS)',
    target: 'audio',
    category: 'audio',
    description: 'Standardizes audio loudness cleanly',
    params: [],
  },
];

export function createEffectInstance(definitionId: string): EffectInstance | null {
  const def = EFFECT_DEFINITIONS.find((d) => d.id === definitionId);
  if (!def) return null;

  const params: Record<string, EffectParameter> = {};
  for (const p of def.params) {
    params[p.key] = {
      value: p.defaultValue,
      min: p.min,
      max: p.max,
      step: p.step,
    };
  }

  return {
    id: `fx_${Math.random().toString(36).slice(2, 10)}`,
    definitionId: def.id,
    name: def.name,
    category: def.category,
    enabled: true,
    params,
  };
}

export function computePreviewCssFilters(effects: EffectInstance[]): {
  filterCss: string;
  vignetteStrength: number;
} {
  const parts: string[] = [];
  let vignetteStrength = 0;

  for (const fx of effects) {
    if (!fx.enabled) continue;
    switch (fx.definitionId) {
      case 'brightness-contrast': {
        const b = Number(fx.params.brightness?.value ?? 0);
        const c = Number(fx.params.contrast?.value ?? 1);
        const s = Number(fx.params.saturation?.value ?? 1);
        parts.push(`brightness(${(1 + b).toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)})`);
        break;
      }
      case 'exposure': {
        const ev = Number(fx.params.exposure?.value ?? 0);
        parts.push(`brightness(${Math.max(0.2, 1 + ev * 0.35).toFixed(2)})`);
        break;
      }
      case 'temperature': {
        const temp = Number(fx.params.temperature?.value ?? 0);
        parts.push(`hue-rotate(${Math.round(temp * -18)}deg) saturate(${(1 + Math.abs(temp) * 0.15).toFixed(2)})`);
        break;
      }
      case 'blur':
      case 'gaussian-blur': {
        const r = Number(fx.params.radius?.value ?? 4);
        parts.push(`blur(${r.toFixed(1)}px)`);
        break;
      }
      case 'sharpen': {
        const a = Number(fx.params.amount?.value ?? 1);
        parts.push(`contrast(${(1 + a * 0.12).toFixed(2)})`);
        break;
      }
      case 'grayscale':
        parts.push('grayscale(1)');
        break;
      case 'sepia':
        parts.push('sepia(1)');
        break;
      case 'vignette':
        vignetteStrength = Math.max(vignetteStrength, Number(fx.params.strength?.value ?? 0.6));
        break;
      case 'rgb-split':
        parts.push('drop-shadow(3px 0 0 rgba(255,0,0,0.45)) drop-shadow(-3px 0 0 rgba(0,180,255,0.45))');
        break;
      default:
        break;
    }
  }

  return {
    filterCss: parts.join(' '),
    vignetteStrength,
  };
}
