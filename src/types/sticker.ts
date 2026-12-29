export type MediaKind = 'video' | 'image';

export type StickerShape = 'square' | 'rounded' | 'circle';

export type FrameMode = 'fill' | 'fit-blur' | 'fit-solid';

export type AudioSourceMode = 'original' | 'record' | 'upload' | 'none';

export type VoiceEffect = 'normal' | 'chipmunk' | 'deep';

export type PlaybackSpeed = 0.75 | 1 | 1.25 | 1.5;

export interface MediaAsset {
  file: File;
  url: string;
  kind: MediaKind;
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
  sizeBytes: number;
}

export interface CustomAudioAsset {
  file: File;
  url: string;
  name: string;
  duration: number;
}

export interface TrimConfig {
  start: number;
  end: number;
  duration: number;
}

export interface FrameConfig {
  mode: FrameMode;
  shape: StickerShape;
  zoom: number;
  offsetX: number; // -1 to 1
  offsetY: number; // -1 to 1
  bgColor: string; // #RRGGBB
}

export interface AudioConfig {
  source: AudioSourceMode;
  mixWithOriginal: boolean;
  customOffsetSec: number;
  volume: number; // 0 to 2
  normalize: boolean;
  speed: PlaybackSpeed;
  voiceEffect: VoiceEffect;
}

export interface CaptionConfig {
  topText: string;
  bottomText: string;
  textColor: string;
  strokeEnabled: boolean;
  fontSize: number; // 28 to 64 on 512px canvas
}

export interface PackMetadata {
  identifier: string;
  name: string;
  publisher: string;
  emojis: string[];
}

export interface StickerProjectState {
  media: MediaAsset | null;
  customAudio: CustomAudioAsset | null;
  trim: TrimConfig;
  frame: FrameConfig;
  audio: AudioConfig;
  caption: CaptionConfig;
  pack: PackMetadata;
}

export interface ExportArtifact {
  format: 'mp4' | 'zip';
  blob: Blob;
  url: string;
  filename: string;
  sizeBytes: number;
  durationSec: number;
  hasSound: boolean;
  webpSizeBytes?: number;
  opusSizeBytes?: number;
  warnings: string[];
}

export const DEFAULT_FRAME_CONFIG: FrameConfig = {
  mode: 'fill',
  shape: 'square',
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  bgColor: '#0b141a',
};

export const DEFAULT_AUDIO_CONFIG: AudioConfig = {
  source: 'original',
  mixWithOriginal: false,
  customOffsetSec: 0,
  volume: 1,
  normalize: true,
  speed: 1,
  voiceEffect: 'normal',
};

export const DEFAULT_CAPTION_CONFIG: CaptionConfig = {
  topText: '',
  bottomText: '',
  textColor: '#ffffff',
  strokeEnabled: true,
  fontSize: 44,
};

export const DEFAULT_PACK_METADATA: PackMetadata = {
  identifier: 'sound_sticker_studio_pack',
  name: 'My Sound Stickers',
  publisher: 'Sound Sticker Studio',
  emojis: ['🔊', '🎬'],
};
