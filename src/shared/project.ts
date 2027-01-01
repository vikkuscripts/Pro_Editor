import type { AspectRatioId, PreviewQualityId, ProxyProfileId } from './hardware';

export const PROJECT_SCHEMA_VERSION = 1;

export type MediaType = 'video' | 'audio' | 'image';
export type TrackType = 'video' | 'audio' | 'text' | 'adjustment';
export type KeyframeEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface ProjectSettings {
  width: number;
  height: number;
  fps: number;
  aspectRatio: AspectRatioId;
  sampleRate: number;
  audioChannels: number;
  previewQuality: PreviewQualityId;
  proxyProfile: ProxyProfileId;
  hardwareAcceleration: boolean;
  encodingThreads: number;
  masterVolumeDb: number;
}

export interface MediaAsset {
  id: string;
  filePath: string;
  fileName: string;
  type: MediaType;
  durationSeconds: number;
  durationFrames: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  audioChannels: number | null;
  sampleRate: number | null;
  codec: string | null;
  fileSize: number;
  thumbnailPath: string | null;
  waveformPath?: string | null;
  proxyPath: string | null;
  proxyStatus: 'none' | 'queued' | 'generating' | 'ready' | 'failed';
  importedAt: string;
  missing: boolean;
}

export interface TransformConfig {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
  anchorX: number;
  anchorY: number;
  flipHorizontal: boolean;
  flipVertical: boolean;
}

export interface CropConfig {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface EffectParameter {
  value: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
}

export interface EffectInstance {
  id: string;
  definitionId: string;
  name: string;
  category: 'color' | 'blur' | 'stylize' | 'audio' | 'creative' | 'advanced';
  enabled: boolean;
  params: Record<string, EffectParameter>;
}

export interface KeyframePoint {
  id: string;
  frame: number;
  value: number;
  easing: KeyframeEasing;
}

export interface KeyframeTrack {
  property: string;
  points: KeyframePoint[];
}

export interface ClipTransition {
  id: string;
  type: 'fade' | 'cross-dissolve' | 'wipe' | 'slide' | 'push' | 'zoom' | 'blur' | 'flash' | 'spin';
  durationFrames: number;
  direction?: 'left' | 'right' | 'up' | 'down';
}

export interface TextOverlayConfig {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  outlineColor: string;
  outlineWidth: number;
  shadow: boolean;
  align: 'left' | 'center' | 'right';
  animation: 'none' | 'fade' | 'slide-up' | 'zoom';
  template: 'plain' | 'lower-third' | 'opening-title' | 'ending-title';
}

export interface SpeedRampPoint {
  frameOffset: number;
  speed: number;
}

export interface TimelineClip {
  id: string;
  assetId: string;
  trackId: string;
  name: string;
  type: MediaType | 'text' | 'adjustment';
  startFrame: number;
  durationFrames: number;
  sourceInFrame: number;
  sourceOutFrame: number;
  speed: number;
  speedRamp?: SpeedRampPoint[];
  reverse: boolean;
  freezeFrame?: boolean;
  transform: TransformConfig;
  crop: CropConfig;
  volumeDb: number;
  pan: number;
  fadeInFrames: number;
  fadeOutFrames: number;
  effects: EffectInstance[];
  keyframes: KeyframeTrack[];
  groupId: string | null;
  transitionIn: ClipTransition | null;
  transitionOut: ClipTransition | null;
  textConfig?: TextOverlayConfig;
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  index: number;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  visible: boolean;
  volumeDb: number;
  pan: number;
  clips: TimelineClip[];
}

export interface TimelineMarker {
  id: string;
  frame: number;
  label: string;
  color: string;
}

export interface ProjectDocument {
  schemaVersion: number;
  id: string;
  name: string;
  filePath: string | null;
  createdAt: string;
  updatedAt: string;
  settings: ProjectSettings;
  assets: MediaAsset[];
  tracks: Track[];
  markers: TimelineMarker[];
}

export function createDefaultTransform(): TransformConfig {
  return {
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    anchorX: 0.5,
    anchorY: 0.5,
    flipHorizontal: false,
    flipVertical: false,
  };
}

export function createDefaultCrop(): CropConfig {
  return {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  };
}

export function createDefaultTextConfig(
  text = 'StudioForge Title',
  template: TextOverlayConfig['template'] = 'plain',
): TextOverlayConfig {
  if (template === 'lower-third') {
    return {
      text,
      fontFamily: 'Segoe UI',
      fontSize: 34,
      fontWeight: 'bold',
      color: '#ffffff',
      backgroundColor: '#1d4ed8',
      backgroundOpacity: 0.85,
      outlineColor: '#000000',
      outlineWidth: 0,
      shadow: true,
      align: 'left',
      animation: 'slide-up',
      template,
    };
  }
  if (template === 'opening-title') {
    return {
      text,
      fontFamily: 'Segoe UI',
      fontSize: 64,
      fontWeight: 'bold',
      color: '#ffffff',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      outlineColor: '#000000',
      outlineWidth: 2,
      shadow: true,
      align: 'center',
      animation: 'zoom',
      template,
    };
  }
  if (template === 'ending-title') {
    return {
      text,
      fontFamily: 'Segoe UI',
      fontSize: 42,
      fontWeight: 'normal',
      color: '#e6e9ef',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      outlineColor: '#000000',
      outlineWidth: 1,
      shadow: true,
      align: 'center',
      animation: 'fade',
      template,
    };
  }
  return {
    text,
    fontFamily: 'Segoe UI',
    fontSize: 48,
    fontWeight: 'bold',
    color: '#ffffff',
    backgroundColor: '#000000',
    backgroundOpacity: 0.45,
    outlineColor: '#000000',
    outlineWidth: 2,
    shadow: true,
    align: 'center',
    animation: 'none',
    template,
  };
}

export function createDefaultProject(name = 'Untitled Sequence'): ProjectDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: 'proj_default',
    name,
    filePath: null,
    createdAt: now,
    updatedAt: now,
    settings: {
      width: 1920,
      height: 1080,
      fps: 30,
      aspectRatio: '16:9',
      sampleRate: 48000,
      audioChannels: 2,
      previewQuality: '540p',
      proxyProfile: '540p',
      hardwareAcceleration: true,
      encodingThreads: 0,
      masterVolumeDb: 0,
    },
    assets: [],
    tracks: [
      {
        id: 'track_v2',
        name: 'V2',
        type: 'video',
        index: 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        volumeDb: 0,
        pan: 0,
        clips: [],
      },
      {
        id: 'track_v1',
        name: 'V1',
        type: 'video',
        index: 0,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        volumeDb: 0,
        pan: 0,
        clips: [],
      },
      {
        id: 'track_a1',
        name: 'A1',
        type: 'audio',
        index: 0,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        volumeDb: 0,
        pan: 0,
        clips: [],
      },
      {
        id: 'track_a2',
        name: 'A2',
        type: 'audio',
        index: 1,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        volumeDb: 0,
        pan: 0,
        clips: [],
      },
    ],
    markers: [],
  };
}
