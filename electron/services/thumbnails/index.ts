/**
 * Thumbnail Generation & Disk Cache Service interface (scheduled for Milestone 2).
 * Designed to generate progressive lightweight JPEG thumbnails without loading full videos into RAM.
 */
export interface ThumbnailOptions {
  width: number;
  height: number;
  timestampSeconds?: number;
}
