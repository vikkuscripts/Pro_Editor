import path from 'node:path';
import type { IpcMainInvokeEvent } from 'electron';
import type {
  MediaDialogCategory,
  OpenMediaDialogRequest,
  SaveDialogRequest,
} from '@shared/ipc';
import {
  PROJECT_FILE_EXTENSION,
  SUPPORTED_AUDIO_EXTENSIONS,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
} from '@shared/hardware';

const ALLOWED_CATEGORIES = new Set<MediaDialogCategory>(['all', 'video', 'audio', 'image']);
const ALLOWED_SAVE_EXTENSIONS = new Set<string>([
  PROJECT_FILE_EXTENSION,
  'mp4',
  'mov',
  'mkv',
  'webm',
  'mp3',
  'wav',
  'aac',
  'srt',
]);

export function isAllowedSenderUrl(urlString: string, devServerUrl?: string): boolean {
  if (!urlString) return false;
  try {
    const parsed = new URL(urlString);
    if (devServerUrl) {
      const devParsed = new URL(devServerUrl);
      if (parsed.origin === devParsed.origin) {
        return true;
      }
    }
    return parsed.protocol === 'file:';
  } catch {
    return false;
  }
}

export function assertTrustedSender(event: IpcMainInvokeEvent, devServerUrl?: string): void {
  const frameUrl = event.senderFrame?.url ?? '';
  if (!isAllowedSenderUrl(frameUrl, devServerUrl)) {
    throw new Error(`Rejected IPC call from untrusted origin: ${frameUrl || 'unknown'}`);
  }
}

export function validateOpenMediaRequest(raw: unknown): Required<OpenMediaDialogRequest> {
  if (raw === undefined || raw === null) {
    return { category: 'all', multiSelect: true };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid openMedia dialog options.');
  }

  const record = raw as Record<string, unknown>;
  const category =
    typeof record.category === 'string' && ALLOWED_CATEGORIES.has(record.category as MediaDialogCategory)
      ? (record.category as MediaDialogCategory)
      : 'all';

  const multiSelect = typeof record.multiSelect === 'boolean' ? record.multiSelect : true;
  return { category, multiSelect };
}

export function sanitizeFileName(input: string, fallback = 'Untitled'): string {
  const cleaned = input
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.+$/g, '')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export function validateSaveDialogRequest(
  raw: unknown,
  defaultExtension: SaveDialogRequest['extension'] = 'sfproj',
): { defaultName: string; extension: NonNullable<SaveDialogRequest['extension']> } {
  if (raw === undefined || raw === null) {
    return { defaultName: 'Untitled', extension: defaultExtension };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid save dialog options.');
  }

  const record = raw as Record<string, unknown>;
  const defaultName =
    typeof record.defaultName === 'string' ? sanitizeFileName(record.defaultName) : 'Untitled';
  const extension =
    typeof record.extension === 'string' && ALLOWED_SAVE_EXTENSIONS.has(record.extension)
      ? (record.extension as NonNullable<SaveDialogRequest['extension']>)
      : defaultExtension;

  return { defaultName, extension };
}

export function validateBooleanFlag(raw: unknown, fieldName: string): boolean {
  if (typeof raw !== 'boolean') {
    throw new Error(`Expected boolean for ${fieldName}.`);
  }
  return raw;
}

export function validateStringArray(raw: unknown, fieldName: string, maxItems = 500): string[] {
  if (!Array.isArray(raw) || raw.length > maxItems) {
    throw new Error(`Expected string array (max ${maxItems}) for ${fieldName}.`);
  }
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new Error(`Invalid entry in ${fieldName}.`);
    }
    result.push(item);
  }
  return result;
}

export function validatePositiveNumber(raw: unknown, fallback: number, min = 1, max = 240): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, raw));
}

export function getAllowedMediaExtensions(category: MediaDialogCategory = 'all'): string[] {
  if (category === 'video') return [...SUPPORTED_VIDEO_EXTENSIONS];
  if (category === 'audio') return [...SUPPORTED_AUDIO_EXTENSIONS];
  if (category === 'image') return [...SUPPORTED_IMAGE_EXTENSIONS];
  return [
    ...SUPPORTED_VIDEO_EXTENSIONS,
    ...SUPPORTED_AUDIO_EXTENSIONS,
    ...SUPPORTED_IMAGE_EXTENSIONS,
  ];
}

export function isSupportedMediaFile(
  filePath: string,
  category: MediaDialogCategory = 'all',
): boolean {
  const ext = path.extname(filePath).replace(/^\./, '').toLowerCase();
  if (!ext) return false;
  return getAllowedMediaExtensions(category).includes(ext);
}
