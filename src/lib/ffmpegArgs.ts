import type { AudioConfig, FrameConfig, MediaKind, TrimConfig } from '../types/sticker';

export const STICKER_SIZE = 512;
export const MAX_STICKER_DURATION = 10;
export const MIN_STICKER_DURATION = 0.3;

const PITCH_MULTIPLIERS: Record<AudioConfig['voiceEffect'], number> = {
  normal: 1,
  chipmunk: 1.35,
  deep: 0.76,
};

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function hexToFfmpegColor(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `0x${cleaned.toLowerCase()}`;
  }
  return '0x0b141a';
}

export function clampTrimRange(
  start: number,
  end: number,
  mediaDuration: number,
  maxDuration: number = MAX_STICKER_DURATION
): TrimConfig {
  const safeMediaDuration = Math.max(MIN_STICKER_DURATION, Number.isFinite(mediaDuration) ? mediaDuration : 5);
  const effectiveMax = Math.min(maxDuration, safeMediaDuration);
  const minWindow = Math.min(MIN_STICKER_DURATION, safeMediaDuration);

  let clampedStart = Math.max(0, Math.min(start, safeMediaDuration - minWindow));
  let clampedEnd = Math.max(clampedStart + minWindow, Math.min(end, safeMediaDuration));

  if (clampedEnd - clampedStart > effectiveMax) {
    clampedEnd = Math.min(safeMediaDuration, clampedStart + effectiveMax);
  }
  if (clampedEnd - clampedStart < minWindow) {
    clampedStart = Math.max(0, clampedEnd - minWindow);
  }

  return {
    start: round3(clampedStart),
    end: round3(clampedEnd),
    duration: round3(clampedEnd - clampedStart),
  };
}

export function buildAtempoChain(factor: number): string[] {
  const safeFactor = Math.max(0.1, Math.min(8, Number.isFinite(factor) ? factor : 1));
  if (Math.abs(safeFactor - 1) < 0.001) {
    return [];
  }

  const stages: string[] = [];
  let remaining = safeFactor;

  while (remaining > 2.0) {
    stages.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    stages.push('atempo=0.5');
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1) >= 0.001) {
    stages.push(`atempo=${round3(remaining)}`);
  }

  return stages;
}

export interface FillCropGeometry {
  scaledW: number;
  scaledH: number;
  cropX: number;
  cropY: number;
}

export function computeFillCropGeometry(
  frame: FrameConfig,
  inputWidth: number,
  inputHeight: number
): FillCropGeometry {
  const w = Math.max(1, inputWidth || STICKER_SIZE);
  const h = Math.max(1, inputHeight || STICKER_SIZE);
  const zoom = Math.max(1, Math.min(3, frame.zoom || 1));
  const offsetX = Math.max(-1, Math.min(1, frame.offsetX || 0));
  const offsetY = Math.max(-1, Math.min(1, frame.offsetY || 0));

  const coverScale = Math.max(STICKER_SIZE / w, STICKER_SIZE / h) * zoom;
  const scaledW = Math.max(STICKER_SIZE, Math.round((w * coverScale) / 2) * 2);
  const scaledH = Math.max(STICKER_SIZE, Math.round((h * coverScale) / 2) * 2);
  const maxShiftX = Math.max(0, scaledW - STICKER_SIZE);
  const maxShiftY = Math.max(0, scaledH - STICKER_SIZE);
  const cropX = Math.round((maxShiftX / 2) * (1 + offsetX));
  const cropY = Math.round((maxShiftY / 2) * (1 + offsetY));

  return { scaledW, scaledH, cropX, cropY };
}

export function buildVideoFrameFilter(
  frame: FrameConfig,
  inputWidth: number,
  inputHeight: number,
  inputLabel: string = '0:v',
  outputLabel: string = 'vframed'
): string {
  if (frame.mode === 'fit-solid') {
    const color = hexToFfmpegColor(frame.bgColor);
    return `[${inputLabel}]scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease,pad=${STICKER_SIZE}:${STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=${color},setsar=1[${outputLabel}]`;
  }

  if (frame.mode === 'fit-blur') {
    return [
      `[${inputLabel}]split=2[vbg_in][vfg_in]`,
      `[vbg_in]scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=increase,crop=${STICKER_SIZE}:${STICKER_SIZE},boxblur=18:2,setsar=1[vbg]`,
      `[vfg_in]scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease,setsar=1[vfg]`,
      `[vbg][vfg]overlay=(W-w)/2:(H-h)/2,setsar=1[${outputLabel}]`,
    ].join(';');
  }

  const { scaledW, scaledH, cropX, cropY } = computeFillCropGeometry(frame, inputWidth, inputHeight);
  return `[${inputLabel}]scale=${scaledW}:${scaledH},crop=${STICKER_SIZE}:${STICKER_SIZE}:${cropX}:${cropY},setsar=1[${outputLabel}]`;
}

export interface AudioFilterGraphResult {
  filterComplex: string;
  mapAudio: string | null;
}

export function buildAudioFilterGraph(
  audio: AudioConfig,
  hasOriginalAudio: boolean,
  hasCustomAudio: boolean,
  clipDuration: number,
  customInputIndex: number = 1,
  appendOpusGranuleFix: boolean = false
): AudioFilterGraphResult {
  if (audio.source === 'none') {
    return { filterComplex: '', mapAudio: null };
  }

  const useOriginal = audio.source === 'original' && hasOriginalAudio;
  const useCustom = (audio.source === 'record' || audio.source === 'upload') && hasCustomAudio;
  const mixBoth = useCustom && audio.mixWithOriginal && hasOriginalAudio;

  if (!useOriginal && !useCustom) {
    return { filterComplex: '', mapAudio: null };
  }

  const speed = audio.speed || 1;
  const pitch = PITCH_MULTIPLIERS[audio.voiceEffect] ?? 1;
  const targetDuration = round3(Math.min(MAX_STICKER_DURATION, Math.max(MIN_STICKER_DURATION, clipDuration / speed)));
  const parts: string[] = [];

  let baseLabel: string;
  if (mixBoth) {
    const offset = Math.max(0, round3(audio.customOffsetSec || 0));
    parts.push(`[0:a]aresample=48000,asetpts=PTS-STARTPTS[aorig]`);
    parts.push(
      `[${customInputIndex}:a]atrim=start=${offset}:duration=${round3(clipDuration)},aresample=48000,asetpts=PTS-STARTPTS[acust]`
    );
    parts.push(`[aorig][acust]amix=inputs=2:duration=first:dropout_transition=0[amixed]`);
    baseLabel = 'amixed';
  } else if (useCustom) {
    const offset = Math.max(0, round3(audio.customOffsetSec || 0));
    parts.push(
      `[${customInputIndex}:a]atrim=start=${offset}:duration=${round3(clipDuration)},aresample=48000,asetpts=PTS-STARTPTS[abase]`
    );
    baseLabel = 'abase';
  } else {
    parts.push(`[0:a]aresample=48000,asetpts=PTS-STARTPTS[abase]`);
    baseLabel = 'abase';
  }

  const postFilters: string[] = [];
  if (pitch !== 1) {
    postFilters.push(`asetrate=${Math.round(48000 * pitch)}`, 'aresample=48000');
  }

  const tempoStages = buildAtempoChain(speed / pitch);
  postFilters.push(...tempoStages);

  const vol = Math.max(0, Math.min(2.5, audio.volume ?? 1));
  if (Math.abs(vol - 1) > 0.01) {
    postFilters.push(`volume=${round3(vol)}`);
  }

  // Skip EBU R128 loudnorm on sub-second clips to prevent 400ms gating block starvation
  if (audio.normalize && targetDuration >= 1.0) {
    postFilters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }

  postFilters.push(`atrim=0:${targetDuration}`, 'asetpts=PTS-STARTPTS');

  if (appendOpusGranuleFix) {
    postFilters.push('aresample=48000:async=1:first_pts=0');
  }

  parts.push(`[${baseLabel}]${postFilters.join(',')}[aout]`);

  return {
    filterComplex: parts.join(';'),
    mapAudio: '[aout]',
  };
}

export interface Mp4EncodeOptions {
  mediaKind: MediaKind;
  inputFile: string;
  outputFile: string;
  inputWidth: number;
  inputHeight: number;
  trim: TrimConfig;
  frame: FrameConfig;
  audio: AudioConfig;
  hasOriginalAudio: boolean;
  customAudioFile: string | null;
  matteFile: string | null;
  captionFile: string | null;
}

export function buildMp4Command(opts: Mp4EncodeOptions): string[] {
  const speed = opts.audio.speed || 1;
  const outputDuration = round3(Math.min(MAX_STICKER_DURATION, Math.max(MIN_STICKER_DURATION, opts.trim.duration / speed)));

  const args: string[] = [];
  let nextInputIdx = 0;

  // Input 0: primary video or static image
  if (opts.mediaKind === 'image') {
    args.push('-loop', '1', '-framerate', '24', '-t', String(outputDuration), '-i', opts.inputFile);
  } else {
    args.push('-ss', String(round3(opts.trim.start)), '-t', String(round3(opts.trim.duration)), '-i', opts.inputFile);
  }
  nextInputIdx += 1;

  // Optional custom audio input
  let customAudioIdx = -1;
  if (opts.customAudioFile && (opts.audio.source === 'record' || opts.audio.source === 'upload')) {
    customAudioIdx = nextInputIdx;
    args.push('-i', opts.customAudioFile);
    nextInputIdx += 1;
  }

  // Optional corner matte input (MP4 opaque corners for rounded/circle)
  let matteIdx = -1;
  if (opts.matteFile && opts.frame.shape !== 'square') {
    matteIdx = nextInputIdx;
    args.push('-i', opts.matteFile);
    nextInputIdx += 1;
  }

  // Optional caption overlay input
  let captionIdx = -1;
  if (opts.captionFile) {
    captionIdx = nextInputIdx;
    args.push('-i', opts.captionFile);
    nextInputIdx += 1;
  }

  const filters: string[] = [];
  filters.push(buildVideoFrameFilter(opts.frame, opts.inputWidth, opts.inputHeight, '0:v', 'vbase'));

  let currentVideo = 'vbase';
  if (opts.mediaKind === 'video' && Math.abs(speed - 1) > 0.001) {
    filters.push(`[${currentVideo}]setpts=(PTS-STARTPTS)/${round3(speed)}[vspd]`);
    currentVideo = 'vspd';
  }

  if (matteIdx !== -1) {
    filters.push(`[${currentVideo}][${matteIdx}:v]overlay=0:0:shortest=0[vmatte]`);
    currentVideo = 'vmatte';
  }

  if (captionIdx !== -1) {
    filters.push(`[${currentVideo}][${captionIdx}:v]overlay=0:0:shortest=0[vcap]`);
    currentVideo = 'vcap';
  }

  filters.push(`[${currentVideo}]fps=24,format=yuv420p[vout]`);

  const audioGraph = buildAudioFilterGraph(
    opts.audio,
    opts.mediaKind === 'video' && opts.hasOriginalAudio,
    customAudioIdx !== -1,
    opts.trim.duration,
    customAudioIdx === -1 ? 1 : customAudioIdx,
    false
  );

  if (audioGraph.filterComplex) {
    filters.push(audioGraph.filterComplex);
  }

  args.push('-filter_complex', filters.join(';'));
  args.push('-map', '[vout]');

  if (audioGraph.mapAudio) {
    args.push('-map', audioGraph.mapAudio, '-c:a', 'aac', '-b:a', '96k', '-ar', '48000');
  } else {
    args.push('-an');
  }

  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-crf',
    '24',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-t',
    String(outputDuration),
    '-y',
    opts.outputFile
  );

  return args;
}

export interface WebpEncodeOptions {
  mediaKind: MediaKind;
  inputFile: string;
  outputFile: string;
  inputWidth: number;
  inputHeight: number;
  trim: TrimConfig;
  frame: FrameConfig;
  speed: number;
  maskFile: string | null;
  captionFile: string | null;
  fps: number;
  quality: number;
}

export function buildWebpCommand(opts: WebpEncodeOptions): string[] {
  const speed = opts.speed || 1;
  const outputDuration = round3(Math.min(MAX_STICKER_DURATION, Math.max(MIN_STICKER_DURATION, opts.trim.duration / speed)));

  const args: string[] = [];
  let nextInputIdx = 0;

  if (opts.mediaKind === 'image') {
    args.push('-i', opts.inputFile);
  } else {
    args.push('-ss', String(round3(opts.trim.start)), '-t', String(round3(opts.trim.duration)), '-i', opts.inputFile);
  }
  nextInputIdx += 1;

  let maskIdx = -1;
  if (opts.maskFile && opts.frame.shape !== 'square') {
    maskIdx = nextInputIdx;
    args.push('-i', opts.maskFile);
    nextInputIdx += 1;
  }

  let captionIdx = -1;
  if (opts.captionFile) {
    captionIdx = nextInputIdx;
    args.push('-i', opts.captionFile);
    nextInputIdx += 1;
  }

  const filters: string[] = [];
  filters.push(buildVideoFrameFilter(opts.frame, opts.inputWidth, opts.inputHeight, '0:v', 'vbase'));

  let currentVideo = 'vbase';
  if (opts.mediaKind === 'video') {
    const timeFilter = Math.abs(speed - 1) > 0.001 ? `setpts=(PTS-STARTPTS)/${round3(speed)},` : '';
    filters.push(`[${currentVideo}]${timeFilter}fps=${opts.fps},format=rgba[vtime]`);
    currentVideo = 'vtime';
  } else {
    filters.push(`[${currentVideo}]format=rgba[vrgba]`);
    currentVideo = 'vrgba';
  }

  if (maskIdx !== -1) {
    filters.push(`[${maskIdx}:v]format=gray[vmask]`);
    filters.push(`[${currentVideo}][vmask]alphamerge[vshaped]`);
    currentVideo = 'vshaped';
  }

  if (captionIdx !== -1) {
    filters.push(`[${currentVideo}][${captionIdx}:v]overlay=0:0:format=auto[vout]`);
  } else {
    filters.push(`[${currentVideo}]copy[vout]`);
  }

  args.push('-filter_complex', filters.join(';'));
  args.push('-map', '[vout]', '-an', '-c:v', 'libwebp', '-lossless', '0', '-compression_level', '4', '-q:v', String(opts.quality));

  if (opts.mediaKind === 'image') {
    args.push('-frames:v', '1');
  } else {
    args.push('-loop', '0', '-t', String(outputDuration));
  }

  args.push('-y', opts.outputFile);
  return args;
}

export interface OpusEncodeOptions {
  inputFile: string;
  outputFile: string;
  trim: TrimConfig;
  audio: AudioConfig;
  hasOriginalAudio: boolean;
  customAudioFile: string | null;
  bitrateKbps: number;
}

export function buildOpusCommand(opts: OpusEncodeOptions): string[] | null {
  const hasCustom = Boolean(opts.customAudioFile && (opts.audio.source === 'record' || opts.audio.source === 'upload'));
  const customInputIndex = hasCustom && opts.hasOriginalAudio && opts.audio.mixWithOriginal ? 1 : 0;

  const audioGraph = buildAudioFilterGraph(
    opts.audio,
    opts.hasOriginalAudio,
    hasCustom,
    opts.trim.duration,
    customInputIndex,
    true
  );

  if (!audioGraph.mapAudio) {
    return null;
  }

  const speed = opts.audio.speed || 1;
  const outputDuration = round3(Math.min(MAX_STICKER_DURATION, Math.max(MIN_STICKER_DURATION, opts.trim.duration / speed)));
  const inputReadDuration = round3(Math.min(opts.trim.duration, MAX_STICKER_DURATION * speed));
  const args: string[] = [];

  if (hasCustom && opts.hasOriginalAudio && opts.audio.mixWithOriginal) {
    args.push('-ss', String(round3(opts.trim.start)), '-t', String(inputReadDuration), '-i', opts.inputFile);
    args.push('-i', opts.customAudioFile!);
  } else if (hasCustom) {
    args.push('-i', opts.customAudioFile!);
  } else {
    args.push('-ss', String(round3(opts.trim.start)), '-t', String(inputReadDuration), '-i', opts.inputFile);
  }

  args.push(
    '-filter_complex',
    audioGraph.filterComplex,
    '-map',
    audioGraph.mapAudio,
    '-vn',
    '-c:a',
    'libopus',
    '-ac',
    '1',
    '-b:a',
    `${opts.bitrateKbps}k`,
    '-t',
    String(outputDuration),
    '-y',
    opts.outputFile
  );

  return args;
}
