import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import JSZip from 'jszip';
import type { ExportArtifact, StickerProjectState } from '../types/sticker';
import {
  buildMp4Command,
  buildOpusCommand,
  buildWebpCommand,
  MAX_STICKER_DURATION,
  MIN_STICKER_DURATION,
} from './ffmpegArgs';
import {
  renderCaptionOverlayPng,
  renderCornerMattePng,
  renderShapeMaskPng,
  renderTrayIconPng,
} from './canvasRenderer';
import { buildContentsJson, buildPackReadme } from './packManifest';

export const FFMPEG_CORE_CDNS = [
  'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm',
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm',
] as const;

const ANIMATED_WEBP_MAX_BYTES = 500_000;
const STATIC_WEBP_MAX_BYTES = 100_000;
const OPUS_MAX_BYTES = 256_000;

const VIDEO_WEBP_LADDER = [
  { fps: 12, quality: 65 },
  { fps: 10, quality: 45 },
  { fps: 8, quality: 28 },
] as const;

const STATIC_WEBP_LADDER = [
  { fps: 1, quality: 80 },
  { fps: 1, quality: 55 },
  { fps: 1, quality: 32 },
] as const;

const OPUS_BITRATE_LADDER = [32, 24] as const;

export interface FFmpegLike {
  loaded: boolean;
  on: (event: 'log' | 'progress', callback: (data: any) => void) => void;
  off: (event: 'log' | 'progress', callback: (data: any) => void) => void;
  load: (config: { coreURL: string; wasmURL: string }) => Promise<unknown>;
  writeFile: (path: string, data: Uint8Array) => Promise<unknown>;
  readFile: (path: string) => Promise<Uint8Array | string>;
  deleteFile: (path: string) => Promise<unknown>;
  exec: (args: string[]) => Promise<number>;
  terminate: () => void;
}

export interface FFmpegServiceDeps {
  createClient?: () => FFmpegLike;
  resolveBlobUrl?: (url: string, mimeType: string) => Promise<string>;
  readFileBytes?: (file: File) => Promise<Uint8Array>;
}

function getFileExtension(file: File, fallback: string): string {
  const match = file.name.match(/\.([a-zA-Z0-9]{2,5})$/);
  if (match) {
    return match[1].toLowerCase();
  }
  const mimeExt = file.type.split('/')[1]?.split(';')[0]?.toLowerCase();
  if (mimeExt && /^[a-z0-9]{2,5}$/.test(mimeExt)) {
    return mimeExt === 'quicktime' ? 'mov' : mimeExt;
  }
  return fallback;
}

function toStrictUint8Array(data: Uint8Array | string): Uint8Array<ArrayBuffer> {
  if (typeof data === 'string') {
    const encoded = new TextEncoder().encode(data);
    const copy = new Uint8Array(encoded.byteLength);
    copy.set(encoded);
    return copy;
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

function computeOutputDuration(project: StickerProjectState): number {
  const speed = project.audio.speed || 1;
  return Math.round(
    Math.min(MAX_STICKER_DURATION, Math.max(MIN_STICKER_DURATION, project.trim.duration / speed)) * 100
  ) / 100;
}

export class FFmpegService {
  private client: FFmpegLike | null = null;
  private loadPromise: Promise<void> | null = null;
  private readonly createClient: () => FFmpegLike;
  private readonly resolveBlobUrl: (url: string, mimeType: string) => Promise<string>;
  private readonly readFileBytes: (file: File) => Promise<Uint8Array>;

  constructor(deps: FFmpegServiceDeps = {}) {
    this.createClient = deps.createClient ?? (() => new FFmpeg() as unknown as FFmpegLike);
    this.resolveBlobUrl = deps.resolveBlobUrl ?? toBlobURL;
    this.readFileBytes = deps.readFileBytes ?? (async (file) => fetchFile(file));
  }

  private getClient(): FFmpegLike {
    if (!this.client) {
      this.client = this.createClient();
    }
    return this.client;
  }

  async load(onStatus?: (message: string) => void): Promise<void> {
    const client = this.getClient();
    if (client.loaded) {
      return;
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }

    this.loadPromise = (async () => {
      let lastError: unknown = null;
      for (let i = 0; i < FFMPEG_CORE_CDNS.length; i += 1) {
        const base = FFMPEG_CORE_CDNS[i];
        try {
          onStatus?.(
            i === 0
              ? 'Loading video engine (first load ~30 MB, cached after)…'
              : 'Primary CDN slow/blocked, trying backup CDN…'
          );
          const coreURL = await this.resolveBlobUrl(`${base}/ffmpeg-core.js`, 'text/javascript');
          const wasmURL = await this.resolveBlobUrl(`${base}/ffmpeg-core.wasm`, 'application/wasm');
          await client.load({ coreURL, wasmURL });
          return;
        } catch (err) {
          lastError = err;
        }
      }
      this.loadPromise = null;
      throw lastError instanceof Error
        ? lastError
        : new Error('Failed to load FFmpeg WASM engine from all CDNs');
    })();

    try {
      await this.loadPromise;
    } catch (err) {
      this.loadPromise = null;
      throw err;
    }
  }

  terminateAndReset(): void {
    if (this.client) {
      try {
        this.client.terminate();
      } catch {
        // Ignore termination cleanup errors
      }
      this.client = null;
    }
    this.loadPromise = null;
  }

  private async probeHasAudio(client: FFmpegLike, inputName: string, fallback: boolean): Promise<boolean> {
    let sawAudioStream = false;
    let sawAnyStream = false;
    const onLog = ({ message }: { message: string }) => {
      if (/Stream #\d+:\d+/.test(message)) {
        sawAnyStream = true;
      }
      if (/Stream #\d+:\d+.*Audio:/i.test(message)) {
        sawAudioStream = true;
      }
    };

    client.on('log', onLog);
    try {
      await client.exec(['-i', inputName, '-t', '0.05', '-f', 'null', '-']);
    } catch {
      // Probing may return non-zero on edge containers; rely on captured logs.
    } finally {
      client.off('log', onLog);
    }

    return sawAnyStream ? sawAudioStream : fallback;
  }

  private async cleanupTempFiles(client: FFmpegLike, files: Set<string>): Promise<void> {
    for (const file of files) {
      try {
        await client.deleteFile(file);
      } catch {
        // File might not have been created
      }
    }
  }

  async exportMp4(
    project: StickerProjectState,
    _traySource: HTMLVideoElement | HTMLImageElement | null,
    onProgress?: (percent: number, stage: string) => void
  ): Promise<ExportArtifact> {
    if (!project.media) {
      throw new Error('Upload a video or photo first.');
    }

    onProgress?.(5, 'Initializing FFmpeg engine…');
    await this.load((msg) => onProgress?.(10, msg));
    const client = this.getClient();
    const tempFiles = new Set<string>();
    const warnings: string[] = [];

    const onEngineProgress = ({ progress }: { progress: number }) => {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
      onProgress?.(25 + Math.round(clamped * 70), 'Encoding WhatsApp-ready MP4…');
    };

    try {
      onProgress?.(18, 'Preparing media and overlays…');
      const inputExt = getFileExtension(project.media.file, project.media.kind === 'image' ? 'png' : 'mp4');
      const inputName = `input.${inputExt}`;
      await client.writeFile(inputName, await this.readFileBytes(project.media.file));
      tempFiles.add(inputName);

      const hasOriginalAudio =
        project.media.kind === 'video'
          ? await this.probeHasAudio(client, inputName, project.media.hasAudio)
          : false;

      if (project.audio.source === 'original' && !hasOriginalAudio) {
        warnings.push('This clip has no audio track — exported without sound. Record or upload audio to add voice.');
      }

      let customAudioName: string | null = null;
      if (
        project.customAudio &&
        (project.audio.source === 'record' || project.audio.source === 'upload')
      ) {
        const audioExt = getFileExtension(project.customAudio.file, 'webm');
        customAudioName = `custom_audio.${audioExt}`;
        await client.writeFile(customAudioName, await this.readFileBytes(project.customAudio.file));
        tempFiles.add(customAudioName);
      }

      let matteName: string | null = null;
      const matteBytes = await renderCornerMattePng(project.frame.shape, project.frame.bgColor);
      if (matteBytes) {
        matteName = 'matte.png';
        await client.writeFile(matteName, matteBytes);
        tempFiles.add(matteName);
      }

      let captionName: string | null = null;
      const captionBytes = await renderCaptionOverlayPng(project.caption);
      if (captionBytes) {
        captionName = 'caption.png';
        await client.writeFile(captionName, captionBytes);
        tempFiles.add(captionName);
      }

      const outputName = 'whatsapp-sound-sticker.mp4';
      tempFiles.add(outputName);

      const args = buildMp4Command({
        mediaKind: project.media.kind,
        inputFile: inputName,
        outputFile: outputName,
        inputWidth: project.media.width,
        inputHeight: project.media.height,
        trim: project.trim,
        frame: project.frame,
        audio: project.audio,
        hasOriginalAudio,
        customAudioFile: customAudioName,
        matteFile: matteName,
        captionFile: captionName,
      });

      client.on('progress', onEngineProgress);
      const exitCode = await client.exec(args);
      if (exitCode !== 0) {
        throw new Error(`FFmpeg MP4 encoding failed (exit code ${exitCode}).`);
      }

      onProgress?.(96, 'Finalizing video…');
      const outputBytes = toStrictUint8Array(await client.readFile(outputName));
      const blob = new Blob([outputBytes], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);

      const hasSound =
        (project.audio.source === 'original' && hasOriginalAudio) ||
        ((project.audio.source === 'record' || project.audio.source === 'upload') && Boolean(customAudioName));

      onProgress?.(100, 'Ready!');
      return {
        format: 'mp4',
        blob,
        url,
        filename: 'whatsapp-sound-sticker.mp4',
        sizeBytes: blob.size,
        durationSec: computeOutputDuration(project),
        hasSound,
        warnings,
      };
    } finally {
      client.off('progress', onEngineProgress);
      await this.cleanupTempFiles(client, tempFiles);
    }
  }

  async exportOfficialPackZip(
    project: StickerProjectState,
    traySource: HTMLVideoElement | HTMLImageElement | null,
    onProgress?: (percent: number, stage: string) => void
  ): Promise<ExportArtifact> {
    if (!project.media) {
      throw new Error('Upload a video or photo first.');
    }

    onProgress?.(5, 'Initializing FFmpeg engine…');
    await this.load((msg) => onProgress?.(10, msg));
    const client = this.getClient();
    const tempFiles = new Set<string>();
    const warnings: string[] = [];

    try {
      onProgress?.(15, 'Preparing sticker assets…');
      const isAnimated = project.media.kind === 'video';
      const inputExt = getFileExtension(project.media.file, isAnimated ? 'mp4' : 'png');
      const inputName = `input.${inputExt}`;
      await client.writeFile(inputName, await this.readFileBytes(project.media.file));
      tempFiles.add(inputName);

      const hasOriginalAudio = isAnimated
        ? await this.probeHasAudio(client, inputName, project.media.hasAudio)
        : false;

      if (project.audio.source === 'original' && !hasOriginalAudio) {
        warnings.push('No audio track detected in this video — pack exported without sound.opus.');
      }

      let customAudioName: string | null = null;
      if (
        project.customAudio &&
        (project.audio.source === 'record' || project.audio.source === 'upload')
      ) {
        const audioExt = getFileExtension(project.customAudio.file, 'webm');
        customAudioName = `custom_audio.${audioExt}`;
        await client.writeFile(customAudioName, await this.readFileBytes(project.customAudio.file));
        tempFiles.add(customAudioName);
      }

      let maskName: string | null = null;
      const maskBytes = await renderShapeMaskPng(project.frame.shape);
      if (maskBytes) {
        maskName = 'mask.png';
        await client.writeFile(maskName, maskBytes);
        tempFiles.add(maskName);
      }

      let captionName: string | null = null;
      const captionBytes = await renderCaptionOverlayPng(project.caption);
      if (captionBytes) {
        captionName = 'caption.png';
        await client.writeFile(captionName, captionBytes);
        tempFiles.add(captionName);
      }

      // 1. Encode WebP with automatic step-down ladder to respect WhatsApp size limits
      const webpOutput = 'sticker.webp';
      tempFiles.add(webpOutput);
      const ladder = isAnimated ? VIDEO_WEBP_LADDER : STATIC_WEBP_LADDER;
      const maxWebpBytes = isAnimated ? ANIMATED_WEBP_MAX_BYTES : STATIC_WEBP_MAX_BYTES;
      let webpBytes = new Uint8Array(0);

      for (let i = 0; i < ladder.length; i += 1) {
        const step = ladder[i];
        onProgress?.(
          25 + i * 16,
          i === 0
            ? `Encoding ${isAnimated ? 'animated' : 'static'} WebP…`
            : `Optimizing WebP size (pass ${i + 1}/${ladder.length})…`
        );
        const webpArgs = buildWebpCommand({
          mediaKind: project.media.kind,
          inputFile: inputName,
          outputFile: webpOutput,
          inputWidth: project.media.width,
          inputHeight: project.media.height,
          trim: project.trim,
          frame: project.frame,
          speed: project.audio.speed,
          maskFile: maskName,
          captionFile: captionName,
          fps: step.fps,
          quality: step.quality,
        });
        const code = await client.exec(webpArgs);
        if (code !== 0) {
          throw new Error(`FFmpeg WebP encoding failed (exit code ${code}).`);
        }
        webpBytes = toStrictUint8Array(await client.readFile(webpOutput));
        if (webpBytes.byteLength <= maxWebpBytes) {
          break;
        }
      }

      if (webpBytes.byteLength > maxWebpBytes) {
        warnings.push(
          `WebP is ${Math.round(webpBytes.byteLength / 1024)} KB (above WhatsApp's ${Math.round(
            maxWebpBytes / 1024
          )} KB pack cap). Try trimming shorter for smaller size.`
        );
      }

      // 2. Encode Opus audio with 32k -> 24k fallback for <= 256 KB
      let opusBytes: Uint8Array<ArrayBuffer> | null = null;
      const opusOutput = 'sound.opus';
      for (let i = 0; i < OPUS_BITRATE_LADDER.length; i += 1) {
        const bitrate = OPUS_BITRATE_LADDER[i];
        const opusArgs = buildOpusCommand({
          inputFile: inputName,
          outputFile: opusOutput,
          trim: project.trim,
          audio: project.audio,
          hasOriginalAudio,
          customAudioFile: customAudioName,
          bitrateKbps: bitrate,
        });
        if (!opusArgs) {
          break;
        }
        tempFiles.add(opusOutput);
        onProgress?.(74 + i * 8, `Encoding WhatsApp Ogg Opus (${bitrate} kbps)…`);
        const code = await client.exec(opusArgs);
        if (code !== 0) {
          throw new Error(`FFmpeg Opus encoding failed (exit code ${code}).`);
        }
        opusBytes = toStrictUint8Array(await client.readFile(opusOutput));
        if (opusBytes.byteLength <= OPUS_MAX_BYTES) {
          break;
        }
      }

      if (opusBytes && opusBytes.byteLength > OPUS_MAX_BYTES) {
        warnings.push(
          `Audio is ${Math.round(opusBytes.byteLength / 1024)} KB (above 256 KB pack limit). Trim slightly shorter.`
        );
      }

      // 3. Render 96x96 tray_image.png & bundle ZIP
      onProgress?.(92, 'Bundling official sticker pack ZIP…');
      const trayBytes = await renderTrayIconPng(traySource, project.frame.bgColor);
      const manifest = buildContentsJson(project.pack, {
        isAnimated,
        hasSound: Boolean(opusBytes),
      });

      const zip = new JSZip();
      zip.file('sticker.webp', webpBytes);
      if (opusBytes) {
        zip.file('sound.opus', opusBytes);
      }
      zip.file('tray_image.png', trayBytes);
      zip.file('contents.json', JSON.stringify(manifest, null, 2));
      zip.file('README.txt', buildPackReadme(project.pack.name));

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);

      onProgress?.(100, 'Pack ZIP ready!');
      return {
        format: 'zip',
        blob,
        url,
        filename: 'whatsapp-sound-sticker-pack.zip',
        sizeBytes: blob.size,
        durationSec: computeOutputDuration(project),
        hasSound: Boolean(opusBytes),
        webpSizeBytes: webpBytes.byteLength,
        opusSizeBytes: opusBytes?.byteLength,
        warnings,
      };
    } finally {
      await this.cleanupTempFiles(client, tempFiles);
    }
  }
}

export const ffmpegService = new FFmpegService();
