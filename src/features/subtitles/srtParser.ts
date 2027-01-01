import {
  createDefaultCrop,
  createDefaultTextConfig,
  createDefaultTransform,
  type TimelineClip,
} from '@shared/project';

function parseSrtTimestampSeconds(raw: string): number | null {
  const match = raw.trim().match(/^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  const ms = Number(match[4]);
  return h * 3600 + m * 60 + s + ms / 1000;
}

function formatSrtTimestamp(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);

  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${String(ms).padStart(3, '0')}`;
}

export function parseSrtToTextClips(
  srtContent: string,
  trackId: string,
  fps: number,
): TimelineClip[] {
  const safeFps = Math.max(1, Math.round(fps));
  const blocks = srtContent.replace(/\r\n/g, '\n').trim().split(/\n{2,}/);
  const clips: TimelineClip[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    const timingLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingLineIdx === -1) continue;

    const [rawStart, rawEnd] = lines[timingLineIdx].split('-->').map((s) => s.trim());
    const startSec = parseSrtTimestampSeconds(rawStart);
    const endSec = parseSrtTimestampSeconds(rawEnd);
    if (startSec === null || endSec === null || endSec <= startSec) continue;

    const textBody = lines.slice(timingLineIdx + 1).join('\n').trim();
    if (!textBody) continue;

    const startFrame = Math.round(startSec * safeFps);
    const durationFrames = Math.max(1, Math.round((endSec - startSec) * safeFps));

    clips.push({
      id: `srt_${Math.random().toString(36).slice(2, 10)}`,
      assetId: 'text_builtin',
      trackId,
      name: textBody.split('\n')[0].slice(0, 28),
      type: 'text',
      startFrame,
      durationFrames,
      sourceInFrame: 0,
      sourceOutFrame: durationFrames,
      speed: 1,
      reverse: false,
      transform: createDefaultTransform(),
      crop: createDefaultCrop(),
      volumeDb: 0,
      pan: 0,
      fadeInFrames: 0,
      fadeOutFrames: 0,
      effects: [],
      keyframes: [],
      groupId: null,
      transitionIn: null,
      transitionOut: null,
      textConfig: createDefaultTextConfig(textBody, 'lower-third'),
    });
  }

  return clips.sort((a, b) => a.startFrame - b.startFrame);
}

export function exportTextClipsToSrt(clips: TimelineClip[], fps: number): string {
  const safeFps = Math.max(1, Math.round(fps));
  const textClips = clips
    .filter((c) => c.type === 'text' && c.textConfig?.text.trim())
    .sort((a, b) => a.startFrame - b.startFrame);

  return textClips
    .map((clip, idx) => {
      const startSec = clip.startFrame / safeFps;
      const endSec = (clip.startFrame + clip.durationFrames) / safeFps;
      return `${idx + 1}\n${formatSrtTimestamp(startSec)} --> ${formatSrtTimestamp(endSec)}\n${clip.textConfig!.text.trim()}`;
    })
    .join('\n\n');
}
