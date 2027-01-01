import { spawn } from 'node:child_process';
import type { MediaCapabilities } from '@shared/ipc';
import { locateMediaBinary } from './binaryLocator';

interface SpawnResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  error?: string;
}

export function runProcess(
  executable: string,
  args: string[],
  timeoutMs = 5000,
  signal?: AbortSignal,
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    if (signal?.aborted) {
      resolve({ exitCode: null, stdout, stderr, timedOut: false, error: 'Aborted' });
      return;
    }

    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true,
    });

    const onAbort = () => {
      child.kill('SIGKILL');
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({ exitCode: null, stdout, stderr, timedOut, error: err.message });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve({ exitCode: code, stdout, stderr, timedOut });
    });
  });
}

function parseVersionLine(output: string): string | null {
  const firstLine = output.split(/\r?\n/, 1)[0]?.trim() ?? '';
  const match = firstLine.match(/version\s+([^\s]+)/i);
  return match ? match[1] : firstLine || null;
}

function parseHwAccels(output: string): string[] {
  const lines = output.split(/\r?\n/).map((line) => line.trim());
  const startIdx = lines.findIndex((line) => line.toLowerCase().includes('hardware acceleration'));
  if (startIdx === -1) return [];
  return lines.slice(startIdx + 1).filter((line) => line.length > 0 && !line.endsWith(':'));
}

const TARGET_ENCODERS = [
  'libx264',
  'libx265',
  'libvpx-vp9',
  'h264_qsv',
  'hevc_qsv',
  'vp9_qsv',
  'h264_mf',
  'hevc_mf',
  'aac',
  'libmp3lame',
  'libopus',
] as const;

function parseAvailableEncoders(output: string): string[] {
  const found = new Set<string>();
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*[VAS.][F.][S.][X.][B.][D.]\s+([^\s]+)/);
    if (!match) continue;
    const encoderName = match[1];
    if ((TARGET_ENCODERS as readonly string[]).includes(encoderName)) {
      found.add(encoderName);
    }
  }
  return Array.from(found);
}

let cachedCapabilities: MediaCapabilities | null = null;

export async function probeMediaCapabilities(forceRefresh = false): Promise<MediaCapabilities> {
  if (cachedCapabilities && !forceRefresh) {
    return cachedCapabilities;
  }

  const ffmpegLoc = locateMediaBinary('ffmpeg');
  const ffprobeLoc = locateMediaBinary('ffprobe');
  const notes: string[] = [];

  let ffmpegVersion: string | null = null;
  let ffprobeVersion: string | null = null;
  let hwAccelMethods: string[] = [];
  let availableEncoders: string[] = [];
  let qsvEncoderUsable = false;

  if (ffmpegLoc.found && ffmpegLoc.path) {
    const [verRes, hwRes, encRes] = await Promise.all([
      runProcess(ffmpegLoc.path, ['-version']),
      runProcess(ffmpegLoc.path, ['-hwaccels']),
      runProcess(ffmpegLoc.path, ['-encoders']),
    ]);

    if (verRes.exitCode === 0) {
      ffmpegVersion = parseVersionLine(verRes.stdout);
      notes.push(`FFmpeg located via ${ffmpegLoc.source}: ${ffmpegLoc.path}`);
    } else {
      notes.push(`FFmpeg probe returned exit code ${verRes.exitCode ?? 'unknown'}`);
    }

    if (hwRes.exitCode === 0) {
      hwAccelMethods = parseHwAccels(hwRes.stdout);
    }

    if (encRes.exitCode === 0) {
      availableEncoders = parseAvailableEncoders(encRes.stdout);
    }

    if (availableEncoders.includes('h264_qsv')) {
      const qsvTest = await runProcess(
        ffmpegLoc.path,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=black:s=128x128:d=0.1',
          '-frames:v',
          '1',
          '-c:v',
          'h264_qsv',
          '-f',
          'null',
          '-',
        ],
        4000,
      );
      qsvEncoderUsable = qsvTest.exitCode === 0;
      notes.push(
        qsvEncoderUsable
          ? 'Intel Quick Sync Video (h264_qsv) hardware test passed.'
          : 'Intel Quick Sync Video (h264_qsv) compiled in FFmpeg, but active GPU/driver test did not succeed; using libx264 fallback.',
      );
    }
  } else {
    notes.push('FFmpeg executable not found on PATH or standard install directories.');
  }

  if (ffprobeLoc.found && ffprobeLoc.path) {
    const probeVerRes = await runProcess(ffprobeLoc.path, ['-version']);
    if (probeVerRes.exitCode === 0) {
      ffprobeVersion = parseVersionLine(probeVerRes.stdout);
      notes.push(`FFprobe located via ${ffprobeLoc.source}: ${ffprobeLoc.path}`);
    }
  } else {
    notes.push('FFprobe executable not found on PATH or standard install directories.');
  }

  const qsvSupported = hwAccelMethods.includes('qsv') && availableEncoders.includes('h264_qsv');
  const d3d11vaSupported = hwAccelMethods.includes('d3d11va');
  const mfSupported = availableEncoders.includes('h264_mf');

  let recommendedVideoEncoder = 'libx264';
  let recommendedEncoderLabel = 'Software H.264 (libx264 veryfast)';

  if (qsvEncoderUsable) {
    recommendedVideoEncoder = 'h264_qsv';
    recommendedEncoderLabel = 'Intel Quick Sync (h264_qsv)';
  } else if (!availableEncoders.includes('libx264') && mfSupported) {
    recommendedVideoEncoder = 'h264_mf';
    recommendedEncoderLabel = 'Windows MediaFoundation (h264_mf)';
  }

  cachedCapabilities = {
    ffmpegAvailable: Boolean(ffmpegLoc.found && ffmpegVersion),
    ffmpegPath: ffmpegLoc.path,
    ffmpegVersion,
    ffprobeAvailable: Boolean(ffprobeLoc.found && ffprobeVersion),
    ffprobePath: ffprobeLoc.path,
    ffprobeVersion,
    hwAccelMethods,
    availableEncoders,
    qsvSupported,
    qsvEncoderUsable,
    d3d11vaSupported,
    mfSupported,
    recommendedVideoEncoder,
    recommendedEncoderLabel,
    probeNotes: notes,
    checkedAt: new Date().toISOString(),
  };

  return cachedCapabilities;
}
