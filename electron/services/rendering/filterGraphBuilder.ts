import type { ExportJobConfig, MediaCapabilities } from '@shared/ipc';
import type {
  EffectInstance,
  MediaAsset,
  ProjectDocument,
  TimelineClip,
  Track,
} from '@shared/project';

export interface FilterGraphPlan {
  args: string[];
  totalDurationSeconds: number;
  videoEncoder: string;
  warnings: string[];
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

export function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/\r?\n/g, ' ');
}

export function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

export function buildAtempoChain(speed: number): string[] {
  const safe = Math.max(0.25, Math.min(8, speed));
  if (Math.abs(safe - 1) < 0.001) return [];

  const filters: string[] = [];
  let remaining = safe;
  while (remaining > 2.0) {
    filters.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1) >= 0.001) {
    filters.push(`atempo=${round3(remaining)}`);
  }
  return filters;
}

function readNumParam(effect: EffectInstance, key: string, fallback: number): number {
  const val = effect.params[key]?.value;
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function readStrParam(effect: EffectInstance, key: string, fallback: string): string {
  const val = effect.params[key]?.value;
  return typeof val === 'string' ? val : fallback;
}

export function buildVideoEffectFilters(effects: EffectInstance[]): string[] {
  const filters: string[] = [];

  for (const fx of effects) {
    if (!fx.enabled) continue;
    switch (fx.definitionId) {
      case 'brightness-contrast': {
        const brightness = readNumParam(fx, 'brightness', 0);
        const contrast = readNumParam(fx, 'contrast', 1);
        const saturation = readNumParam(fx, 'saturation', 1);
        const gamma = readNumParam(fx, 'gamma', 1);
        filters.push(
          `eq=brightness=${round3(brightness)}:contrast=${round3(contrast)}:saturation=${round3(saturation)}:gamma=${round3(gamma)}`,
        );
        break;
      }
      case 'exposure': {
        const ev = readNumParam(fx, 'exposure', 0);
        filters.push(`eq=brightness=${round3(ev * 0.25)}`);
        break;
      }
      case 'temperature': {
        const temp = readNumParam(fx, 'temperature', 0); // -1 cool .. +1 warm
        const tint = readNumParam(fx, 'tint', 0);
        filters.push(
          `colorbalance=rs=${round3(temp * 0.25)}:gs=${round3(tint * 0.15)}:bs=${round3(-temp * 0.25)}`,
        );
        break;
      }
      case 'blur':
      case 'gaussian-blur': {
        const sigma = Math.max(0.1, readNumParam(fx, 'radius', 4));
        filters.push(`gblur=sigma=${round3(sigma)}`);
        break;
      }
      case 'sharpen': {
        const amount = Math.max(0, Math.min(3, readNumParam(fx, 'amount', 1)));
        filters.push(`unsharp=5:5:${round3(amount)}:5:5:0`);
        break;
      }
      case 'vignette': {
        const angle = Math.max(0.2, Math.min(1.5, readNumParam(fx, 'strength', 0.6)));
        filters.push(`vignette=angle=${round3(angle)}`);
        break;
      }
      case 'grayscale': {
        filters.push('hue=s=0');
        break;
      }
      case 'sepia': {
        filters.push(
          'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131:0:0:0:0:1',
        );
        break;
      }
      case 'noise':
      case 'film-grain': {
        const strength = Math.max(1, Math.min(60, readNumParam(fx, 'strength', 12)));
        filters.push(`noise=alls=${Math.round(strength)}:allf=t+u`);
        break;
      }
      case 'pixelate': {
        const factor = Math.max(2, Math.min(32, Math.round(readNumParam(fx, 'blockSize', 8))));
        filters.push(
          `scale=trunc(iw/${factor}):trunc(ih/${factor}):flags=neighbor,scale=iw*${factor}:ih*${factor}:flags=neighbor`,
        );
        break;
      }
      case 'rgb-split':
      case 'chromatic-aberration': {
        const shift = Math.max(1, Math.min(20, Math.round(readNumParam(fx, 'shift', 4))));
        filters.push(`rgbashift=rh=${shift}:bh=-${shift}`);
        break;
      }
      case 'chromakey': {
        const color = readStrParam(fx, 'color', '0x00ff00').replace('#', '0x');
        const similarity = Math.max(0.01, Math.min(0.6, readNumParam(fx, 'similarity', 0.18)));
        const blend = Math.max(0, Math.min(0.4, readNumParam(fx, 'blend', 0.08)));
        filters.push(`colorkey=${color}:${round3(similarity)}:${round3(blend)}`);
        break;
      }
      case 'lut3d': {
        const lutPath = readStrParam(fx, 'filePath', '');
        if (lutPath) {
          filters.push(`lut3d=file='${escapeFilterPath(lutPath)}'`);
        }
        break;
      }
      default:
        break;
    }
  }

  return filters;
}

export function buildAudioEffectFilters(effects: EffectInstance[]): string[] {
  const filters: string[] = [];

  for (const fx of effects) {
    if (!fx.enabled) continue;
    switch (fx.definitionId) {
      case 'eq-3band': {
        const bass = readNumParam(fx, 'bass', 0);
        const treble = readNumParam(fx, 'treble', 0);
        if (Math.abs(bass) > 0.1) filters.push(`bass=g=${round3(bass)}`);
        if (Math.abs(treble) > 0.1) filters.push(`treble=g=${round3(treble)}`);
        break;
      }
      case 'highpass': {
        const freq = Math.max(20, Math.min(2000, readNumParam(fx, 'frequency', 100)));
        filters.push(`highpass=f=${Math.round(freq)}`);
        break;
      }
      case 'lowpass': {
        const freq = Math.max(500, Math.min(18000, readNumParam(fx, 'frequency', 8000)));
        filters.push(`lowpass=f=${Math.round(freq)}`);
        break;
      }
      case 'compressor': {
        const thresholdDb = readNumParam(fx, 'threshold', -18);
        const ratio = Math.max(1, Math.min(20, readNumParam(fx, 'ratio', 4)));
        const thresholdLin = Math.pow(10, thresholdDb / 20);
        filters.push(`acompressor=threshold=${round3(thresholdLin)}:ratio=${round3(ratio)}:attack=15:release=180`);
        break;
      }
      case 'echo': {
        const decay = Math.max(0.1, Math.min(0.8, readNumParam(fx, 'decay', 0.35)));
        const delayMs = Math.max(40, Math.min(1000, readNumParam(fx, 'delayMs', 220)));
        filters.push(`aecho=0.8:0.88:${Math.round(delayMs)}:${round3(decay)}`);
        break;
      }
      case 'noise-gate': {
        const thresholdDb = readNumParam(fx, 'threshold', -40);
        const thresholdLin = Math.pow(10, thresholdDb / 20);
        filters.push(`agate=threshold=${round3(thresholdLin)}`);
        break;
      }
      case 'normalize': {
        filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
        break;
      }
      default:
        break;
    }
  }

  return filters;
}

function resolveVideoEncoder(
  config: ExportJobConfig,
  capabilities: MediaCapabilities,
  warnings: string[],
): string {
  if (config.audioOnly || !config.videoCodec) return 'none';

  if (config.videoCodec === 'h264') {
    if (config.useHardwareAcceleration && capabilities.qsvEncoderUsable) {
      return 'h264_qsv';
    }
    if (config.useHardwareAcceleration && !capabilities.qsvEncoderUsable) {
      warnings.push('Intel QSV hardware encoder unavailable; using software libx264.');
    }
    return 'libx264';
  }

  if (config.videoCodec === 'h265') {
    if (config.useHardwareAcceleration && capabilities.availableEncoders.includes('hevc_qsv') && capabilities.qsvEncoderUsable) {
      return 'hevc_qsv';
    }
    return 'libx265';
  }

  if (config.videoCodec === 'vp9') {
    return 'libvpx-vp9';
  }

  return 'libx264';
}

function computeClipPositionExpressions(
  clip: TimelineClip,
  fps: number,
  canvasWidth: number,
  canvasHeight: number,
): { xExpr: string; yExpr: string } {
  const posXTrack = clip.keyframes.find((k) => k.property === 'x');
  const posYTrack = clip.keyframes.find((k) => k.property === 'y');
  const startSec = round3(clip.startFrame / fps);
  const durSec = Math.max(0.05, round3(clip.durationFrames / fps));

  let xOffsetExpr = `${round3(clip.transform.x)}`;
  if (posXTrack && posXTrack.points.length >= 2) {
    const sorted = [...posXTrack.points].sort((a, b) => a.frame - b.frame);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    xOffsetExpr = `(${round3(first.value)}+(${round3(last.value - first.value)})*min(1,max(0,(t-${startSec})/${durSec})))`;
  }

  let yOffsetExpr = `${round3(clip.transform.y)}`;
  if (posYTrack && posYTrack.points.length >= 2) {
    const sorted = [...posYTrack.points].sort((a, b) => a.frame - b.frame);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    yOffsetExpr = `(${round3(first.value)}+(${round3(last.value - first.value)})*min(1,max(0,(t-${startSec})/${durSec})))`;
  }

  const baseCenterX = `(${canvasWidth}-w)/2+${xOffsetExpr}`;
  const baseCenterY = `(${canvasHeight}-h)/2+${yOffsetExpr}`;

  if (clip.transitionIn?.type === 'slide' || clip.transitionIn?.type === 'push') {
    const transSec = Math.max(0.05, round3(clip.transitionIn.durationFrames / fps));
    const dir = clip.transitionIn.direction ?? 'left';
    if (dir === 'left') {
      return {
        xExpr: `if(lt(t-${startSec},${transSec}),-${canvasWidth}+((${canvasWidth}+(${baseCenterX}))*(t-${startSec})/${transSec}),${baseCenterX})`,
        yExpr: baseCenterY,
      };
    }
    if (dir === 'right') {
      return {
        xExpr: `if(lt(t-${startSec},${transSec}),${canvasWidth}-((${canvasWidth}-(${baseCenterX}))*(t-${startSec})/${transSec}),${baseCenterX})`,
        yExpr: baseCenterY,
      };
    }
  }

  return { xExpr: baseCenterX, yExpr: baseCenterY };
}

export function buildExportPlan(
  project: ProjectDocument,
  config: ExportJobConfig,
  capabilities: MediaCapabilities,
): FilterGraphPlan {
  const fps = Math.max(1, Math.round(config.fps));
  const projectFps = Math.max(1, Math.round(project.settings.fps));
  const assetMap = new Map<string, MediaAsset>(project.assets.map((a) => [a.id, a]));
  const warnings: string[] = [];

  const allClips = project.tracks.flatMap((t) => t.clips);
  if (allClips.length === 0) {
    throw new Error('Timeline is empty. Add at least one clip before exporting.');
  }

  let maxEndFrame = 1;
  for (const clip of allClips) {
    const end = clip.startFrame + clip.durationFrames;
    if (end > maxEndFrame) maxEndFrame = end;
  }
  const totalDurationSeconds = Math.max(0.1, round3(maxEndFrame / projectFps));

  const args: string[] = ['-hide_banner', '-y'];
  const filterChains: string[] = [];

  // Visual tracks rendered bottom-to-top
  const visualTracks: Track[] = project.tracks
    .filter((t) => (t.type === 'video' || t.type === 'adjustment') && t.visible && !t.muted)
    .slice()
    .reverse();

  const textTracks: Track[] = project.tracks
    .filter((t) => t.type === 'text' && t.visible && !t.muted)
    .slice()
    .reverse();

  const audioTracks = project.tracks.filter((t) => t.type === 'audio');
  const anyAudioSolo = audioTracks.some((t) => t.solo);
  const activeAudioTracks = audioTracks.filter((t) => !t.muted && (!anyAudioSolo || t.solo));

  let inputCount = 0;
  let currentVideoLabel = '';

  if (!config.audioOnly) {
    // Input 0: Black base canvas
    args.push(
      '-f',
      'lavfi',
      '-i',
      `color=c=black:s=${config.width}x${config.height}:r=${fps}:d=${totalDurationSeconds}`,
    );
    currentVideoLabel = '[0:v]';
    inputCount = 1;

    let overlayIndex = 0;
    for (const track of visualTracks) {
      for (const clip of track.clips) {
        const asset = assetMap.get(clip.assetId);
        if (!asset || asset.missing) {
          warnings.push(`Skipped missing asset: ${clip.name}`);
          continue;
        }

        const startSec = round3(clip.startFrame / projectFps);
        const durSec = Math.max(0.04, round3(clip.durationFrames / projectFps));
        const endSec = round3(startSec + durSec);
        const srcInSec = round3(clip.sourceInFrame / projectFps);
        const srcDurSec = Math.max(0.04, round3((clip.sourceOutFrame - clip.sourceInFrame) / projectFps));

        const inIdx = inputCount++;
        if (clip.type === 'image') {
          args.push('-loop', '1', '-framerate', String(fps), '-t', String(durSec), '-i', asset.filePath);
        } else if (clip.freezeFrame) {
          args.push('-ss', String(srcInSec), '-i', asset.filePath);
        } else {
          args.push('-ss', String(srcInSec), '-t', String(srcDurSec), '-i', asset.filePath);
        }

        const vFilters: string[] = [];
        if (clip.freezeFrame) {
          vFilters.push(`trim=end_frame=1,tpad=stop_mode=clone:stop_duration=${durSec}`);
        }
        if (clip.reverse && clip.type !== 'image') {
          vFilters.push('reverse');
        }

        // Crop
        const { top, right, bottom, left } = clip.crop;
        if (top > 0 || right > 0 || bottom > 0 || left > 0) {
          const wRatio = Math.max(0.05, 1 - (left + right) / 100);
          const hRatio = Math.max(0.05, 1 - (top + bottom) / 100);
          vFilters.push(
            `crop=iw*${round3(wRatio)}:ih*${round3(hRatio)}:iw*${round3(left / 100)}:ih*${round3(top / 100)}`,
          );
        }

        // Speed & timing
        const speed = Math.max(0.25, Math.min(8, clip.speed));
        if (clip.type !== 'image' && Math.abs(speed - 1) >= 0.001) {
          vFilters.push(`setpts=(PTS-STARTPTS)/${round3(speed)}`);
        } else {
          vFilters.push('setpts=PTS-STARTPTS');
        }
        vFilters.push(`fps=${fps}`);

        // Scale to project frame * clip transform scale
        const scaleX = Math.max(0.1, Math.min(4, clip.transform.scaleX));
        const scaleY = Math.max(0.1, Math.min(4, clip.transform.scaleY));
        const targetBoxW = Math.max(2, Math.round((config.width * scaleX) / 2) * 2);
        const targetBoxH = Math.max(2, Math.round((config.height * scaleY) / 2) * 2);
        vFilters.push(
          `scale=${targetBoxW}:${targetBoxH}:force_original_aspect_ratio=decrease:flags=bilinear,setsar=1`,
        );

        if (clip.transform.flipHorizontal) vFilters.push('hflip');
        if (clip.transform.flipVertical) vFilters.push('vflip');

        // User-selected video effects
        vFilters.push(...buildVideoEffectFilters(clip.effects));

        // Ensure alpha channel for rotation, opacity, or fade transitions
        vFilters.push('format=yuva420p');

        if (Math.abs(clip.transform.rotation) >= 0.1) {
          const rad = round3((clip.transform.rotation * Math.PI) / 180);
          vFilters.push(`rotate=${rad}:c=black@0:ow=rotw(${rad}):oh=roth(${rad})`);
        }

        if (clip.transform.opacity < 0.999) {
          vFilters.push(`colorchannelmixer=aa=${round3(Math.max(0, Math.min(1, clip.transform.opacity)))}`);
        }

        if (clip.transitionIn && (clip.transitionIn.type === 'fade' || clip.transitionIn.type === 'cross-dissolve')) {
          const d = Math.min(durSec / 2, round3(clip.transitionIn.durationFrames / projectFps));
          if (d > 0.02) vFilters.push(`fade=t=in:st=0:d=${d}:alpha=1`);
        }

        if (clip.transitionOut && (clip.transitionOut.type === 'fade' || clip.transitionOut.type === 'cross-dissolve')) {
          const d = Math.min(durSec / 2, round3(clip.transitionOut.durationFrames / projectFps));
          const fadeStart = Math.max(0, round3(durSec - d));
          if (d > 0.02) vFilters.push(`fade=t=out:st=${fadeStart}:d=${d}:alpha=1`);
        }

        // Shift PTS to timeline position
        vFilters.push(`setpts=PTS+${startSec}/TB`);

        const clipLabel = `[vc${overlayIndex}]`;
        const outLabel = `[vo${overlayIndex}]`;
        overlayIndex += 1;

        filterChains.push(`[${inIdx}:v]${vFilters.join(',')}${clipLabel}`);
        const { xExpr, yExpr } = computeClipPositionExpressions(clip, projectFps, config.width, config.height);
        filterChains.push(
          `${currentVideoLabel}${clipLabel}overlay=x='${xExpr}':y='${yExpr}':eof_action=pass:enable='between(t,${startSec},${endSec})'${outLabel}`,
        );
        currentVideoLabel = outLabel;
      }
    }

    // Apply Text / Subtitle overlays via drawtext
    let textIndex = 0;
    for (const track of textTracks) {
      for (const clip of track.clips) {
        if (!clip.textConfig || !clip.textConfig.text.trim()) continue;
        const tc = clip.textConfig;
        const startSec = round3(clip.startFrame / projectFps);
        const endSec = round3((clip.startFrame + clip.durationFrames) / projectFps);
        const scaledFontSize = Math.max(12, Math.round((tc.fontSize * config.height) / 1080));

        const xExpr =
          tc.align === 'left'
            ? `48+${Math.round(clip.transform.x)}`
            : tc.align === 'right'
              ? `w-tw-48+${Math.round(clip.transform.x)}`
              : `(w-tw)/2+${Math.round(clip.transform.x)}`;
        const defaultBaseY = tc.template === 'lower-third' ? 'h-th-72' : '(h-th)/2';
        const yExpr = `${defaultBaseY}+${Math.round((clip.transform.y * config.height) / 1080)}`;

        const drawArgs = [
          `text='${escapeDrawtext(tc.text)}'`,
          `font='${escapeDrawtext(tc.fontFamily)}'`,
          `fontsize=${scaledFontSize}`,
          `fontcolor=${tc.color}@${round3(clip.transform.opacity)}`,
          `x=${xExpr}`,
          `y=${yExpr}`,
          `borderw=${tc.outlineWidth}`,
          `bordercolor=${tc.outlineColor}`,
          tc.backgroundOpacity > 0.02
            ? `box=1:boxcolor=${tc.backgroundColor}@${round3(tc.backgroundOpacity)}:boxborderw=14`
            : 'box=0',
          tc.shadow ? 'shadowcolor=black@0.75:shadowx=2:shadowy=2' : '',
          `enable='between(t,${startSec},${endSec})'`,
        ]
          .filter(Boolean)
          .join(':');

        const nextLabel = `[vt${textIndex++}]`;
        filterChains.push(`${currentVideoLabel}drawtext=${drawArgs}${nextLabel}`);
        currentVideoLabel = nextLabel;
      }
    }

    // Final video output format
    filterChains.push(`${currentVideoLabel}format=yuv420p[vout]`);
  }

  // Audio track mixing
  const audioInputLabels: string[] = [];
  let audioIndex = 0;

  for (const track of activeAudioTracks) {
    for (const clip of track.clips) {
      const asset = assetMap.get(clip.assetId);
      if (!asset || asset.missing) continue;
      if (asset.type === 'video' && (asset.audioChannels ?? 0) === 0) continue;

      const startSec = round3(clip.startFrame / projectFps);
      const durSec = Math.max(0.04, round3(clip.durationFrames / projectFps));
      const srcInSec = round3(clip.sourceInFrame / projectFps);
      const srcDurSec = Math.max(0.04, round3((clip.sourceOutFrame - clip.sourceInFrame) / projectFps));

      const inIdx = inputCount++;
      args.push('-ss', String(srcInSec), '-t', String(srcDurSec), '-i', asset.filePath);

      const aFilters: string[] = ['aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo'];
      if (clip.reverse) aFilters.push('areverse');
      aFilters.push(...buildAtempoChain(clip.speed));
      aFilters.push('asetpts=PTS-STARTPTS');
      aFilters.push(`atrim=duration=${durSec}`);
      aFilters.push(...buildAudioEffectFilters(clip.effects));

      if (clip.fadeInFrames > 0) {
        const fadeInSec = Math.min(durSec / 2, round3(clip.fadeInFrames / projectFps));
        if (fadeInSec > 0.01) aFilters.push(`afade=t=in:st=0:d=${fadeInSec}`);
      }
      if (clip.fadeOutFrames > 0) {
        const fadeOutSec = Math.min(durSec / 2, round3(clip.fadeOutFrames / projectFps));
        const st = Math.max(0, round3(durSec - fadeOutSec));
        if (fadeOutSec > 0.01) aFilters.push(`afade=t=out:st=${st}:d=${fadeOutSec}`);
      }

      const combinedDb = clip.volumeDb + track.volumeDb;
      if (Math.abs(combinedDb) >= 0.1) {
        aFilters.push(`volume=${round3(combinedDb)}dB`);
      }

      const delayMs = Math.max(0, Math.round(startSec * 1000));
      if (delayMs > 0) {
        aFilters.push(`adelay=${delayMs}|${delayMs}`);
      }
      aFilters.push(`apad=whole_dur=${totalDurationSeconds}`);

      const aLabel = `[ac${audioIndex++}]`;
      filterChains.push(`[${inIdx}:a]${aFilters.join(',')}${aLabel}`);
      audioInputLabels.push(aLabel);
    }
  }

  if (audioInputLabels.length > 0) {
    const masterDb = project.settings.masterVolumeDb ?? 0;
    const mixExpr =
      audioInputLabels.length === 1
        ? `${audioInputLabels[0]}volume=${round3(masterDb)}dB,alimiter=limit=0.98[aout]`
        : `${audioInputLabels.join('')}amix=inputs=${audioInputLabels.length}:duration=longest:dropout_transition=0:normalize=0,volume=${round3(masterDb)}dB,alimiter=limit=0.98[aout]`;
    filterChains.push(mixExpr);
  } else {
    const silenceIdx = inputCount++;
    args.push('-f', 'lavfi', '-t', String(totalDurationSeconds), '-i', 'anullsrc=r=48000:cl=stereo');
    filterChains.push(`[${silenceIdx}:a]anull[aout]`);
  }

  args.push('-filter_complex', filterChains.join(';'));

  const videoEncoder = resolveVideoEncoder(config, capabilities, warnings);
  if (!config.audioOnly) {
    args.push('-map', '[vout]', '-map', '[aout]');
    args.push('-c:v', videoEncoder);

    if (videoEncoder === 'libx264' || videoEncoder === 'libx265') {
      args.push('-preset', config.preset, '-crf', String(config.crf), '-pix_fmt', 'yuv420p');
    } else if (videoEncoder === 'h264_qsv' || videoEncoder === 'hevc_qsv') {
      args.push('-global_quality', String(config.crf));
    } else if (videoEncoder === 'libvpx-vp9') {
      args.push('-crf', String(config.crf), '-b:v', '0');
    }

    if (config.videoBitrateKbps && config.videoBitrateKbps > 0) {
      args.push('-b:v', `${config.videoBitrateKbps}k`);
    }
  } else {
    args.push('-map', '[aout]', '-vn');
  }

  // Audio codec
  if (config.audioCodec === 'aac') {
    args.push('-c:a', 'aac', '-b:a', `${config.audioBitrateKbps}k`);
  } else if (config.audioCodec === 'mp3') {
    args.push('-c:a', 'libmp3lame', '-b:a', `${config.audioBitrateKbps}k`);
  } else if (config.audioCodec === 'opus') {
    args.push('-c:a', 'libopus', '-b:a', `${config.audioBitrateKbps}k`);
  } else {
    args.push('-c:a', 'pcm_s16le');
  }

  if (config.threads > 0) {
    args.push('-threads', String(config.threads));
  }

  if (config.container === 'mp4' || config.container === 'mov') {
    args.push('-movflags', '+faststart');
  }

  args.push('-t', String(totalDurationSeconds), '-progress', 'pipe:1', config.outputPath);

  return {
    args,
    totalDurationSeconds,
    videoEncoder,
    warnings,
  };
}
