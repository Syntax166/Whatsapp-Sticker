import { describe, it, expect, vi, beforeEach } from 'vitest';
import JSZip from 'jszip';
import { FFmpegService, FFMPEG_CORE_CDNS, type FFmpegLike } from '../src/lib/ffmpegService';
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_CAPTION_CONFIG,
  DEFAULT_FRAME_CONFIG,
  DEFAULT_PACK_METADATA,
  type StickerProjectState,
} from '../src/types/sticker';

vi.mock('../src/lib/canvasRenderer', () => ({
  renderCaptionOverlayPng: vi.fn().mockResolvedValue(null),
  renderShapeMaskPng: vi.fn().mockResolvedValue(null),
  renderCornerMattePng: vi.fn().mockResolvedValue(null),
  renderTrayIconPng: vi.fn().mockResolvedValue(new Uint8Array([137, 80, 78, 71, 1, 2, 3])),
}));

function makeFakeProject(overrides: Partial<StickerProjectState> = {}): StickerProjectState {
  const file = new File([new Uint8Array([1, 2, 3, 4])], 'clip.mp4', { type: 'video/mp4' });
  return {
    media: {
      file,
      url: 'blob:clip',
      kind: 'video',
      width: 1280,
      height: 720,
      duration: 6,
      hasAudio: true,
      sizeBytes: 4,
    },
    customAudio: null,
    trim: { start: 0, end: 5, duration: 5 },
    frame: { ...DEFAULT_FRAME_CONFIG },
    audio: { ...DEFAULT_AUDIO_CONFIG },
    caption: { ...DEFAULT_CAPTION_CONFIG },
    pack: { ...DEFAULT_PACK_METADATA },
    ...overrides,
  };
}

function createFakeAdapter(options?: {
  failFirstLoad?: boolean;
  webpSizes?: number[];
  opusSizes?: number[];
  mp4Size?: number;
  probeLogHasAudio?: boolean;
}) {
  let loadAttempts = 0;
  let webpAttempt = 0;
  let opusAttempt = 0;
  const files = new Map<string, Uint8Array>();
  const execCalls: string[][] = [];
  const logListeners: Array<(e: { message: string }) => void> = [];
  const progressListeners: Array<(e: { progress: number }) => void> = [];

  const client: FFmpegLike = {
    loaded: false,
    on: (event, cb) => {
      if (event === 'log') logListeners.push(cb as (e: { message: string }) => void);
      if (event === 'progress') progressListeners.push(cb as (e: { progress: number }) => void);
    },
    off: (event, cb) => {
      if (event === 'log') {
        const idx = logListeners.indexOf(cb as (e: { message: string }) => void);
        if (idx >= 0) logListeners.splice(idx, 1);
      }
      if (event === 'progress') {
        const idx = progressListeners.indexOf(cb as (e: { progress: number }) => void);
        if (idx >= 0) progressListeners.splice(idx, 1);
      }
    },
    load: vi.fn(async () => {
      loadAttempts += 1;
      if (options?.failFirstLoad && loadAttempts === 1) {
        throw new Error('Primary CDN blocked');
      }
      client.loaded = true;
    }),
    writeFile: vi.fn(async (name: string, data: Uint8Array) => {
      files.set(name, data);
    }),
    readFile: vi.fn(async (name: string) => {
      return files.get(name) ?? new Uint8Array([9, 9, 9]);
    }),
    deleteFile: vi.fn(async (name: string) => {
      files.delete(name);
    }),
    exec: vi.fn(async (args: string[]) => {
      execCalls.push(args);
      // Probe invocation (-i input -f null -)
      if (args.includes('null')) {
        if (options?.probeLogHasAudio !== false) {
          logListeners.forEach((fn) => fn({ message: 'Stream #0:1(und): Audio: aac, 48000 Hz' }));
        }
        return 0;
      }

      progressListeners.forEach((fn) => fn({ progress: 0.5 }));
      const out = args[args.length - 1];
      if (out.endsWith('.webp')) {
        const size = options?.webpSizes?.[webpAttempt] ?? 120_000;
        webpAttempt += 1;
        files.set(out, new Uint8Array(size));
      } else if (out.endsWith('.opus')) {
        const size = options?.opusSizes?.[opusAttempt] ?? 22_000;
        opusAttempt += 1;
        files.set(out, new Uint8Array(size));
      } else if (out.endsWith('.mp4')) {
        files.set(out, new Uint8Array(options?.mp4Size ?? 180_000));
      }
      progressListeners.forEach((fn) => fn({ progress: 1 }));
      return 0;
    }),
    terminate: vi.fn(() => {
      client.loaded = false;
    }),
  };

  return { client, execCalls, files, getLoadAttempts: () => loadAttempts };
}

beforeEach(() => {
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock-artifact'),
    revokeObjectURL: vi.fn(),
  });
});

describe('FFmpegService', () => {
  it('falls back to secondary CDN when primary CDN fails during load', async () => {
    const { client, getLoadAttempts } = createFakeAdapter({ failFirstLoad: true });
    const urlsTried: string[] = [];
    const service = new FFmpegService({
      createClient: () => client,
      resolveBlobUrl: async (url) => {
        urlsTried.push(url);
        return `blob:${url}`;
      },
      readFileBytes: async () => new Uint8Array([1, 2, 3]),
    });

    await service.load();
    expect(getLoadAttempts()).toBe(2);
    expect(urlsTried.some((u) => u.startsWith(FFMPEG_CORE_CDNS[0]))).toBe(true);
    expect(urlsTried.some((u) => u.startsWith(FFMPEG_CORE_CDNS[1]))).toBe(true);
  });

  it('steps down animated WebP quality/fps until <= 500 KB and builds valid ZIP pack', async () => {
    const { client, execCalls } = createFakeAdapter({
      webpSizes: [650_000, 520_000, 380_000],
      opusSizes: [30_000],
    });
    const service = new FFmpegService({
      createClient: () => client,
      resolveBlobUrl: async (url) => url,
      readFileBytes: async () => new Uint8Array([1, 2, 3]),
    });

    const artifact = await service.exportOfficialPackZip(makeFakeProject(), null);
    const webpExecs = execCalls.filter((args) => args[args.length - 1] === 'sticker.webp');
    expect(webpExecs).toHaveLength(3);
    expect(artifact.webpSizeBytes).toBe(380_000);
    expect(artifact.opusSizeBytes).toBe(30_000);
    expect(artifact.hasSound).toBe(true);

    const zip = await JSZip.loadAsync(artifact.blob);
    expect(Object.keys(zip.files).sort()).toEqual([
      'README.txt',
      'contents.json',
      'sound.opus',
      'sticker.webp',
      'tray_image.png',
    ]);
    const manifest = JSON.parse(await zip.file('contents.json')!.async('string'));
    expect(manifest.sticker_packs[0].animated_sticker_pack).toBe(true);
    expect(manifest.sticker_packs[0].stickers[0].sound_file).toBe('sound.opus');
  });

  it('steps down static photo WebP to <= 100 KB and sets animated_sticker_pack: false', async () => {
    const { client, execCalls } = createFakeAdapter({
      webpSizes: [145_000, 72_000],
    });
    const service = new FFmpegService({
      createClient: () => client,
      resolveBlobUrl: async (url) => url,
      readFileBytes: async () => new Uint8Array([1, 2, 3]),
    });

    const photoProject = makeFakeProject({
      media: {
        file: new File([new Uint8Array([1, 2])], 'meme.png', { type: 'image/png' }),
        url: 'blob:meme',
        kind: 'image',
        width: 800,
        height: 800,
        duration: 5,
        hasAudio: false,
        sizeBytes: 2,
      },
      customAudio: {
        file: new File([new Uint8Array([3, 4])], 'voice.webm', { type: 'audio/webm' }),
        url: 'blob:voice',
        name: 'voice.webm',
        duration: 4,
      },
      audio: { ...DEFAULT_AUDIO_CONFIG, source: 'record' },
    });

    const artifact = await service.exportOfficialPackZip(photoProject, null);
    const webpExecs = execCalls.filter((args) => args[args.length - 1] === 'sticker.webp');
    expect(webpExecs).toHaveLength(2);
    expect(artifact.webpSizeBytes).toBe(72_000);

    const zip = await JSZip.loadAsync(artifact.blob);
    const manifest = JSON.parse(await zip.file('contents.json')!.async('string'));
    expect(manifest.sticker_packs[0].animated_sticker_pack).toBe(false);
  });

  it('retries Opus at 24k when 32k exceeds 256 KB', async () => {
    const { client, execCalls } = createFakeAdapter({
      webpSizes: [210_000],
      opusSizes: [280_000, 190_000],
    });
    const service = new FFmpegService({
      createClient: () => client,
      resolveBlobUrl: async (url) => url,
      readFileBytes: async () => new Uint8Array([1, 2, 3]),
    });

    const artifact = await service.exportOfficialPackZip(makeFakeProject(), null);
    const opusExecs = execCalls.filter((args) => args[args.length - 1] === 'sound.opus');
    expect(opusExecs).toHaveLength(2);
    expect(opusExecs[1]).toContain('24k');
    expect(artifact.opusSizeBytes).toBe(190_000);
  });

  it('handles silent videos gracefully without sound.opus and surfaces a warning', async () => {
    const { client } = createFakeAdapter({
      webpSizes: [180_000],
      probeLogHasAudio: false,
    });
    const service = new FFmpegService({
      createClient: () => client,
      resolveBlobUrl: async (url) => url,
      readFileBytes: async () => new Uint8Array([1, 2, 3]),
    });

    const silentProject = makeFakeProject();
    silentProject.media!.hasAudio = false;
    const artifact = await service.exportOfficialPackZip(silentProject, null);

    expect(artifact.hasSound).toBe(false);
    expect(artifact.warnings.some((w) => /no audio/i.test(w))).toBe(true);

    const zip = await JSZip.loadAsync(artifact.blob);
    expect(zip.file('sound.opus')).toBeNull();
    const manifest = JSON.parse(await zip.file('contents.json')!.async('string'));
    expect(manifest.sticker_packs[0].stickers[0].sound_file).toBeUndefined();
  });
});
