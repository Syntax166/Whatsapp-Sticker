import { describe, it, expect } from 'vitest';
import {
  clampTrimRange,
  buildAtempoChain,
  computeFillCropGeometry,
  buildVideoFrameFilter,
  buildAudioFilterGraph,
  buildMp4Command,
  buildWebpCommand,
  buildOpusCommand,
} from '../src/lib/ffmpegArgs';
import type { AudioConfig, FrameConfig } from '../src/types/sticker';

const baseFrame: FrameConfig = {
  mode: 'fill',
  shape: 'square',
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  bgColor: '#0b141a',
};

const baseAudio: AudioConfig = {
  source: 'original',
  mixWithOriginal: false,
  customOffsetSec: 0,
  volume: 1,
  normalize: false,
  speed: 1,
  voiceEffect: 'normal',
};

describe('clampTrimRange', () => {
  it('clamps short videos under 5s without producing negative or overflowing ranges', () => {
    const res = clampTrimRange(0, 5, 2.3);
    expect(res.start).toBe(0);
    expect(res.end).toBeCloseTo(2.3, 3);
    expect(res.duration).toBeCloseTo(2.3, 3);
  });

  it('caps duration at maxDuration (10s default)', () => {
    const res = clampTrimRange(1, 20, 30, 10);
    expect(res.start).toBe(1);
    expect(res.end).toBe(11);
    expect(res.duration).toBe(10);
  });

  it('enforces a minimum 0.3s clip window when start approaches end', () => {
    const res = clampTrimRange(4.95, 5, 5);
    expect(res.end).toBe(5);
    expect(res.duration).toBeGreaterThanOrEqual(0.3);
    expect(res.start).toBeCloseTo(4.7, 3);
  });
});

describe('buildAtempoChain', () => {
  it('chains atempo filters when factor is below 0.5', () => {
    const chain = buildAtempoChain(0.35);
    expect(chain.length).toBeGreaterThanOrEqual(2);
    let product = 1;
    for (const stage of chain) {
      const match = stage.match(/^atempo=([0-9.]+)$/);
      expect(match).not.toBeNull();
      const val = Number(match![1]);
      expect(val).toBeGreaterThanOrEqual(0.5);
      expect(val).toBeLessThanOrEqual(2.0);
      product *= val;
    }
    expect(product).toBeCloseTo(0.35, 3);
  });

  it('chains atempo filters when factor exceeds 2.0', () => {
    const chain = buildAtempoChain(2.4);
    expect(chain.length).toBeGreaterThanOrEqual(2);
    let product = 1;
    for (const stage of chain) {
      const val = Number(stage.split('=')[1]);
      expect(val).toBeGreaterThanOrEqual(0.5);
      expect(val).toBeLessThanOrEqual(2.0);
      product *= val;
    }
    expect(product).toBeCloseTo(2.4, 3);
  });
});

describe('buildVideoFrameFilter', () => {
  it('generates a 512x512 crop filter for fill mode', () => {
    const filter = buildVideoFrameFilter(baseFrame, 1920, 1080);
    expect(filter).toContain('scale=');
    expect(filter).toContain('crop=512:512:');
  });

  it('generates a padded 512x512 filter for fit-solid mode using bgColor', () => {
    const filter = buildVideoFrameFilter(
      { ...baseFrame, mode: 'fit-solid', bgColor: '#123456' },
      1920,
      1080
    );
    expect(filter).toContain('pad=512:512:');
    expect(filter).toContain('0x123456');
  });

  it('generates a blurred background composite for fit-blur mode', () => {
    const filter = buildVideoFrameFilter({ ...baseFrame, mode: 'fit-blur' }, 1080, 1920);
    expect(filter).toContain('boxblur=');
    expect(filter).toContain('overlay=(W-w)/2:(H-h)/2');
  });

  it('computes exact fill crop geometry that pans on zoomed 1:1 square videos', () => {
    const geom = computeFillCropGeometry({ ...baseFrame, zoom: 2, offsetX: 1, offsetY: -1 }, 512, 512);
    expect(geom.scaledW).toBe(1024);
    expect(geom.scaledH).toBe(1024);
    expect(geom.cropX).toBe(512);
    expect(geom.cropY).toBe(0);
  });
});

describe('buildAudioFilterGraph', () => {
  it('returns null audio mapping for muted video when original audio is selected', () => {
    const res = buildAudioFilterGraph(baseAudio, false, false, 5);
    expect(res.mapAudio).toBeNull();
    expect(res.filterComplex).toBe('');
  });

  it('applies duration-preserving chipmunk pitch shift with compensating atempo', () => {
    const res = buildAudioFilterGraph(
      { ...baseAudio, voiceEffect: 'chipmunk', speed: 1.5, normalize: true },
      true,
      false,
      5
    );
    expect(res.mapAudio).toBe('[aout]');
    expect(res.filterComplex).toContain('asetrate=');
    expect(res.filterComplex).toContain('aresample=48000');
    expect(res.filterComplex).toContain('atempo=');
    expect(res.filterComplex).toContain('loudnorm=');
  });

  it('applies deep voice shift with chained atempo when combined with slow speed', () => {
    const res = buildAudioFilterGraph(
      { ...baseAudio, voiceEffect: 'deep', speed: 0.75 },
      true,
      false,
      5
    );
    expect(res.mapAudio).toBe('[aout]');
    expect(res.filterComplex).toContain('asetrate=');
    expect(res.filterComplex).toContain('atempo=');
  });

  it('skips loudnorm on very short clips (< 1.0s) to avoid EBU R128 gating starvation', () => {
    const res = buildAudioFilterGraph(
      { ...baseAudio, normalize: true, speed: 1 },
      true,
      false,
      0.5
    );
    expect(res.mapAudio).toBe('[aout]');
    expect(res.filterComplex).not.toContain('loudnorm=');
  });

  it('mixes original video audio with custom audio when mixWithOriginal is true', () => {
    const res = buildAudioFilterGraph(
      { ...baseAudio, source: 'upload', mixWithOriginal: true, customOffsetSec: 2.5 },
      true,
      true,
      5,
      1
    );
    expect(res.mapAudio).toBe('[aout]');
    expect(res.filterComplex).toContain('amix=inputs=2:duration=first');
  });
});

describe('buildMp4Command', () => {
  it('builds a WhatsApp-compatible H.264 yuv420p + AAC MP4 command for video', () => {
    const args = buildMp4Command({
      mediaKind: 'video',
      inputFile: 'input.mp4',
      outputFile: 'out.mp4',
      inputWidth: 1280,
      inputHeight: 720,
      trim: { start: 1, end: 6, duration: 5 },
      frame: baseFrame,
      audio: baseAudio,
      hasOriginalAudio: true,
      customAudioFile: null,
      matteFile: null,
      captionFile: 'caption.png',
    });

    expect(args).toContain('libx264');
    expect(args).toContain('ultrafast');
    expect(args).toContain('yuv420p');
    expect(args).toContain('+faststart');
    expect(args).toContain('aac');
    expect(args).toContain('48000');
    expect(args).toContain('caption.png');
    expect(args[args.length - 1]).toBe('out.mp4');
  });

  it('uses -loop 1 and explicit -t duration for static photo inputs', () => {
    const args = buildMp4Command({
      mediaKind: 'image',
      inputFile: 'photo.png',
      outputFile: 'out.mp4',
      inputWidth: 1000,
      inputHeight: 1000,
      trim: { start: 0, end: 5, duration: 5 },
      frame: baseFrame,
      audio: { ...baseAudio, source: 'record' },
      hasOriginalAudio: false,
      customAudioFile: 'voice.webm',
      matteFile: null,
      captionFile: null,
    });

    expect(args).toContain('-loop');
    expect(args).toContain('1');
    expect(args).toContain('-t');
    expect(args).toContain('voice.webm');
  });

  it('resets STARTPTS in setpts when speed != 1 for both MP4 and WebP', () => {
    const mp4Args = buildMp4Command({
      mediaKind: 'video',
      inputFile: 'input.mp4',
      outputFile: 'out.mp4',
      inputWidth: 720,
      inputHeight: 720,
      trim: { start: 1, end: 5, duration: 4 },
      frame: baseFrame,
      audio: { ...baseAudio, speed: 1.5 },
      hasOriginalAudio: true,
      customAudioFile: null,
      matteFile: null,
      captionFile: null,
    });
    expect(mp4Args[mp4Args.indexOf('-filter_complex') + 1]).toContain('setpts=(PTS-STARTPTS)/1.5');

    const webpArgs = buildWebpCommand({
      mediaKind: 'video',
      inputFile: 'input.mp4',
      outputFile: 'sticker.webp',
      inputWidth: 720,
      inputHeight: 720,
      trim: { start: 1, end: 5, duration: 4 },
      frame: baseFrame,
      speed: 1.5,
      maskFile: null,
      captionFile: null,
      fps: 12,
      quality: 65,
    });
    expect(webpArgs[webpArgs.indexOf('-filter_complex') + 1]).toContain('setpts=(PTS-STARTPTS)/1.5');
  });
});

describe('buildWebpCommand', () => {
  it('uses alphamerge for rounded/circle animated WebP and omits it for square', () => {
    const roundedArgs = buildWebpCommand({
      mediaKind: 'video',
      inputFile: 'input.mp4',
      outputFile: 'sticker.webp',
      inputWidth: 720,
      inputHeight: 720,
      trim: { start: 0, end: 4, duration: 4 },
      frame: { ...baseFrame, shape: 'circle' },
      speed: 1,
      maskFile: 'mask.png',
      captionFile: 'caption.png',
      fps: 12,
      quality: 65,
    });

    const fcIdx = roundedArgs.indexOf('-filter_complex');
    expect(fcIdx).toBeGreaterThan(-1);
    expect(roundedArgs[fcIdx + 1]).toContain('alphamerge');
    expect(roundedArgs).toContain('libwebp');
    expect(roundedArgs).toContain('-loop');
    expect(roundedArgs).toContain('0');

    const squareArgs = buildWebpCommand({
      mediaKind: 'video',
      inputFile: 'input.mp4',
      outputFile: 'sticker.webp',
      inputWidth: 720,
      inputHeight: 720,
      trim: { start: 0, end: 4, duration: 4 },
      frame: { ...baseFrame, shape: 'square' },
      speed: 1,
      maskFile: null,
      captionFile: null,
      fps: 12,
      quality: 65,
    });
    const sqFcIdx = squareArgs.indexOf('-filter_complex');
    expect(squareArgs[sqFcIdx + 1]).not.toContain('alphamerge');
  });

  it('encodes single-frame static WebP for photo inputs', () => {
    const args = buildWebpCommand({
      mediaKind: 'image',
      inputFile: 'photo.jpg',
      outputFile: 'sticker.webp',
      inputWidth: 800,
      inputHeight: 600,
      trim: { start: 0, end: 5, duration: 5 },
      frame: baseFrame,
      speed: 1,
      maskFile: null,
      captionFile: null,
      fps: 12,
      quality: 75,
    });
    expect(args).toContain('-frames:v');
    expect(args).toContain('1');
  });
});

describe('buildOpusCommand', () => {
  it('enforces WhatsApp mono Opus spec with aresample granule fix and <= 10s cap', () => {
    const args = buildOpusCommand({
      inputFile: 'input.mp4',
      outputFile: 'sound.opus',
      trim: { start: 0, end: 12, duration: 12 },
      audio: baseAudio,
      hasOriginalAudio: true,
      customAudioFile: null,
      bitrateKbps: 32,
    });

    expect(args).not.toBeNull();
    expect(args!).toContain('libopus');
    expect(args!).toContain('-ac');
    expect(args!).toContain('1');
    expect(args!).toContain('32k');
    const fcIdx = args!.indexOf('-filter_complex');
    expect(args![fcIdx + 1]).toContain('aresample=48000:async=1:first_pts=0');
    const tIdx = args!.indexOf('-t');
    expect(Number(args![tIdx + 1])).toBeLessThanOrEqual(10);
  });

  it('returns null when no audio track is available', () => {
    const args = buildOpusCommand({
      inputFile: 'muted.mp4',
      outputFile: 'sound.opus',
      trim: { start: 0, end: 5, duration: 5 },
      audio: baseAudio,
      hasOriginalAudio: false,
      customAudioFile: null,
      bitrateKbps: 32,
    });
    expect(args).toBeNull();
  });
});
