/**
 * Media Import Service interface (scheduled for Milestone 2).
 * Will coordinate FFprobe analysis, SQLite asset metadata persistence, and thumbnail scheduling.
 */
export interface MediaImportProgress {
  totalFiles: number;
  processedFiles: number;
  currentFile: string;
}
