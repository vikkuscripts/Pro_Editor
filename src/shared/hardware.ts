export type ProxyProfileId = '360p' | '540p' | '720p' | 'original';
export type PreviewQualityId = '360p' | '540p' | '720p' | 'full';
export type AspectRatioId = '16:9' | '9:16' | '1:1' | '4:3' | 'custom';

export interface ProxyProfile {
  id: ProxyProfileId;
  label: string;
  width: number | null;
  height: number | null;
  codec: string;
  description: string;
}

export const PROXY_PROFILES: Record<ProxyProfileId, ProxyProfile> = {
  '360p': {
    id: '360p',
    label: '360p Ultra-Light',
    width: 640,
    height: 360,
    codec: 'libx264',
    description: 'Fastest timeline scrubbing for multi-layer HD/4K footage',
  },
  '540p': {
    id: '540p',
    label: '540p Balanced (Recommended)',
    width: 960,
    height: 540,
    codec: 'libx264',
    description: 'Default 960x540 H.264 proxy tuned for 8 GB RAM / Core i3',
  },
  '720p': {
    id: '720p',
    label: '720p Crisp',
    width: 1280,
    height: 720,
    codec: 'libx264',
    description: 'Higher detail proxy with moderate disk and CPU usage',
  },
  original: {
    id: 'original',
    label: 'Original Media',
    width: null,
    height: null,
    codec: 'source',
    description: 'Bypass proxy cache and decode original source files',
  },
};

export interface PreviewQualityOption {
  id: PreviewQualityId;
  label: string;
  maxHeight: number | null;
  note: string;
}

export const PREVIEW_QUALITIES: PreviewQualityOption[] = [
  { id: '360p', label: '360p', maxHeight: 360, note: 'Low CPU mode' },
  { id: '540p', label: '540p', maxHeight: 540, note: 'Recommended (Default)' },
  { id: '720p', label: '720p', maxHeight: 720, note: 'Balanced HD' },
  { id: 'full', label: 'Full', maxHeight: null, note: 'Project native resolution' },
];

export interface ExportPreset {
  id: string;
  label: string;
  category: 'video' | 'audio';
  container: 'mp4' | 'mov' | 'mkv' | 'webm' | 'mp3' | 'wav' | 'aac';
  videoCodec: 'h264' | 'h265' | 'vp9' | null;
  audioCodec: 'aac' | 'mp3' | 'pcm' | 'opus';
  width: number | null;
  height: number | null;
  fps: number | null;
  x264Preset: 'ultrafast' | 'veryfast' | 'medium' | 'slow' | null;
  crf: number | null;
  audioBitrateKbps: number | null;
  highMemoryWarning?: boolean;
  description: string;
}

export const EXPORT_PRESETS: ExportPreset[] = [
  {
    id: 'quick',
    label: 'Quick (720p 30fps)',
    category: 'video',
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    width: 1280,
    height: 720,
    fps: 30,
    x264Preset: 'veryfast',
    crf: 23,
    audioBitrateKbps: 160,
    description: 'Fast H.264/AAC export for drafts and quick sharing',
  },
  {
    id: 'standard',
    label: 'Standard (1080p 30fps)',
    category: 'video',
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    width: 1920,
    height: 1080,
    fps: 30,
    x264Preset: 'veryfast',
    crf: 20,
    audioBitrateKbps: 192,
    description: 'Recommended balanced 1080p MP4 export',
  },
  {
    id: 'high',
    label: 'High Quality (1080p 30fps)',
    category: 'video',
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    width: 1920,
    height: 1080,
    fps: 30,
    x264Preset: 'medium',
    crf: 17,
    audioBitrateKbps: 256,
    description: 'Higher visual fidelity with slower software encoding',
  },
  {
    id: 'uhd-4k',
    label: '4K Ultra HD (2160p 30fps)',
    category: 'video',
    container: 'mp4',
    videoCodec: 'h264',
    audioCodec: 'aac',
    width: 3840,
    height: 2160,
    fps: 30,
    x264Preset: 'veryfast',
    crf: 19,
    audioBitrateKbps: 256,
    highMemoryWarning: true,
    description: 'Optional 4K output — requires substantial RAM and render time on 8 GB systems',
  },
  {
    id: 'audio-mp3',
    label: 'Audio Only (MP3 320k)',
    category: 'audio',
    container: 'mp3',
    videoCodec: null,
    audioCodec: 'mp3',
    width: null,
    height: null,
    fps: null,
    x264Preset: null,
    crf: null,
    audioBitrateKbps: 320,
    description: 'Mixed stereo MP3 audio export',
  },
  {
    id: 'audio-wav',
    label: 'Audio Only (WAV PCM)',
    category: 'audio',
    container: 'wav',
    videoCodec: null,
    audioCodec: 'pcm',
    width: null,
    height: null,
    fps: null,
    x264Preset: null,
    crf: null,
    audioBitrateKbps: null,
    description: 'Uncompressed lossless PCM audio export',
  },
  {
    id: 'audio-aac',
    label: 'Audio Only (AAC 256k)',
    category: 'audio',
    container: 'aac',
    videoCodec: null,
    audioCodec: 'aac',
    width: null,
    height: null,
    fps: null,
    x264Preset: null,
    crf: null,
    audioBitrateKbps: 256,
    description: 'High-efficiency AAC audio export',
  },
];

export const SUPPORTED_VIDEO_EXTENSIONS = ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v'] as const;
export const SUPPORTED_AUDIO_EXTENSIONS = ['mp3', 'wav', 'aac', 'flac', 'm4a', 'ogg'] as const;
export const SUPPORTED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff'] as const;
export const PROJECT_FILE_EXTENSION = 'sfproj' as const;

export const HARDWARE_OPTIMIZATION_DEFAULTS = {
  targetRamGb: 8,
  defaultMemoryCacheMb: 256,
  defaultPreviewQuality: '540p' as PreviewQualityId,
  defaultProxyProfile: '540p' as ProxyProfileId,
  defaultFps: 30,
  maxConcurrentHeavyJobs: 1,
  defaultSoftwarePreset: 'veryfast' as const,
  metricsPollIntervalMs: 5000,
};
