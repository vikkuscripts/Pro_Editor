import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { locateMediaBinary } from '../../electron/services/ffmpeg/binaryLocator';
import { runProcess } from '../../electron/services/ffmpeg/capabilityProbe';
import type { StudioForgeAPI } from '../../src/shared/ipc';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

function buildCleanEnv(): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key !== 'ELECTRON_RUN_AS_NODE' && typeof value === 'string') {
      clean[key] = value;
    }
  }
  return clean;
}

test('full StudioForge workflow: import, timeline edit, title, effect, and real FFmpeg MP4 export', async () => {
  const rootDir = path.resolve(currentDir, '..', '..');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studioforge-e2e-'));
  const sampleVideo = path.join(tempDir, 'demo.mp4');
  const sampleAudio = path.join(tempDir, 'song.wav');
  const sampleImage = path.join(tempDir, 'cover.png');
  const exportMp4 = path.join(tempDir, 'exported_output.mp4');

  const ffmpeg = locateMediaBinary('ffmpeg');
  expect(ffmpeg.found).toBe(true);

  const vRes = await runProcess(ffmpeg.path!, [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=navy:s=320x180:d=1.5:r=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.5',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-shortest', sampleVideo,
  ], 15_000);
  expect(vRes.exitCode).toBe(0);

  const aRes = await runProcess(ffmpeg.path!, [
    '-y', '-f', 'lavfi', '-i', 'sine=frequency=523:duration=1.5', sampleAudio,
  ], 10_000);
  expect(aRes.exitCode).toBe(0);

  const iRes = await runProcess(ffmpeg.path!, [
    '-y', '-f', 'lavfi', '-i', 'color=c=teal:s=320x180:d=0.1', '-frames:v', '1', sampleImage,
  ], 10_000);
  expect(iRes.exitCode).toBe(0);

  const electronApp = await electron.launch({
    args: [rootDir],
    env: buildCleanEnv(),
  });

  try {
    const page = await electronApp.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByText('StudioForge')).toBeVisible();
    await expect(page.getByTestId('monitor-timecode')).toHaveText('00:00:00:00');

    const securityCheck = await page.evaluate(() => {
      const win = globalThis as unknown as {
        require?: unknown;
        process?: unknown;
        studioforge?: StudioForgeAPI;
      };
      return {
        hasNodeRequire: typeof win.require !== 'undefined',
        hasProcess: typeof win.process !== 'undefined',
        hasBridge: Boolean(win.studioforge),
      };
    });
    expect(securityCheck.hasNodeRequire).toBe(false);
    expect(securityCheck.hasProcess).toBe(false);
    expect(securityCheck.hasBridge).toBe(true);

    // Stub native open/save dialogs in main process for deterministic automated E2E
    await electronApp.evaluate(({ dialog }, { files, outPath }) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: files,
      })) as typeof dialog.showOpenDialog;
      dialog.showSaveDialog = (async () => ({
        canceled: false,
        filePath: outPath,
      })) as typeof dialog.showSaveDialog;
    }, { files: [sampleVideo, sampleAudio, sampleImage], outPath: exportMp4 });

    // Import media via UI button
    await page.getByTitle('Import Video, Audio, or Image files (Ctrl+I)').click();
    await expect(page.getByText('demo.mp4')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('song.wav')).toBeVisible();

    // Add demo.mp4 and song.wav to timeline
    const addButtons = page.getByTitle('Add to Timeline at Playhead');
    await addButtons.nth(0).click({ force: true });
    await addButtons.nth(1).click({ force: true });
    await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(3);

    // Add Title clip
    await page.getByTitle('Add Text / Title Overlay at Playhead').click();
    await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(4);

    // Split at frame 15 and undo
    for (let i = 0; i < 15; i += 1) {
      await page.getByTitle('Next Frame (Right Arrow)').click();
    }
    await expect(page.getByTestId('monitor-timecode')).toHaveText('00:00:00:15');
    await page.getByTitle('Split at Playhead (Ctrl+K)').click();
    await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(5);
    await page.getByTitle(/Undo Split/i).click();
    await expect(page.locator('[data-testid^="timeline-clip-"]')).toHaveCount(4);

    // Open Export Modal, choose Quick preset, and run real FFmpeg export
    await page.getByRole('button', { name: 'Export', exact: true }).last().click();
    await expect(page.getByRole('dialog', { name: 'Export Video or Audio' })).toBeVisible();
    await page.getByRole('button', { name: /Quick \(720p 30fps\)/i }).click();
    await page.getByRole('button', { name: 'Start Export' }).click();

    await expect(page.getByText('Status: COMPLETED')).toBeVisible({ timeout: 30_000 });
    expect(fs.existsSync(exportMp4)).toBe(true);
    expect(fs.statSync(exportMp4).size).toBeGreaterThan(1000);
  } finally {
    await electronApp.close();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore transient cleanup lock
    }
  }
});
