/**
 * Proxy Media Generation Service interface (scheduled for Milestone 3/8, core 8GB/i3 optimization).
 * Default profile: 960x540 H.264 stored in local proxy cache.
 */
export interface ProxyGenerationRequest {
  assetId: string;
  sourcePath: string;
  targetWidth: number;
  targetHeight: number;
  useHardwareEncoder: boolean;
}
