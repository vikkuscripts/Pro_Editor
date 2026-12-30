import { describe, expect, it } from 'vitest';
import {
  isAllowedSenderUrl,
  isSupportedMediaFile,
  sanitizeFileName,
  validateOpenMediaRequest,
  validateSaveDialogRequest,
} from '../../electron/ipc/validators';

describe('IPC security validators', () => {
  it('accepts trusted dev origin and local file URLs while rejecting foreign origins', () => {
    const devUrl = 'http://127.0.0.1:5173';
    expect(isAllowedSenderUrl('http://127.0.0.1:5173/', devUrl)).toBe(true);
    expect(isAllowedSenderUrl('file:///D:/Pro%20Editor/dist/index.html', devUrl)).toBe(true);
    expect(isAllowedSenderUrl('https://evil.example.com/', devUrl)).toBe(false);
    expect(isAllowedSenderUrl('http://127.0.0.1:9999/', devUrl)).toBe(false);
    expect(isAllowedSenderUrl('', devUrl)).toBe(false);
  });

  it('validates media open dialog payloads strictly', () => {
    expect(validateOpenMediaRequest(undefined)).toEqual({ category: 'all', multiSelect: true });
    expect(validateOpenMediaRequest({ category: 'audio', multiSelect: false })).toEqual({
      category: 'audio',
      multiSelect: false,
    });
    expect(validateOpenMediaRequest({ category: 'invalid' })).toEqual({
      category: 'all',
      multiSelect: true,
    });
    expect(() => validateOpenMediaRequest(['bad'])).toThrow();
  });

  it('sanitizes filenames and restricts save extensions', () => {
    expect(sanitizeFileName('my<clip>:01?.mp4')).toBe('my_clip__01_.mp4');
    expect(validateSaveDialogRequest({ defaultName: 'Proj*1', extension: 'sfproj' })).toEqual({
      defaultName: 'Proj_1',
      extension: 'sfproj',
    });
    expect(validateSaveDialogRequest({ extension: 'exe' }, 'sfproj').extension).toBe('sfproj');
  });

  it('filters supported media extensions accurately', () => {
    expect(isSupportedMediaFile('C:\\Videos\\clip.MP4', 'video')).toBe(true);
    expect(isSupportedMediaFile('C:\\Audio\\song.flac', 'audio')).toBe(true);
    expect(isSupportedMediaFile('C:\\Images\\pic.webp', 'image')).toBe(true);
    expect(isSupportedMediaFile('C:\\Scripts\\run.bat', 'all')).toBe(false);
  });
});
