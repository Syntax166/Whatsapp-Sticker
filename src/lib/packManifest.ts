import type { PackMetadata } from '../types/sticker';

export interface WhatsAppStickerEntry {
  image_file: string;
  emojis: string[];
  sound_file?: string;
}

export interface WhatsAppStickerPack {
  identifier: string;
  name: string;
  publisher: string;
  tray_image_file: string;
  image_data_version: string;
  avoid_cache: boolean;
  animated_sticker_pack: boolean;
  stickers: WhatsAppStickerEntry[];
}

export interface WhatsAppContentsManifest {
  android_play_store_link: string;
  ios_app_store_link: string;
  sticker_packs: WhatsAppStickerPack[];
}

export function sanitizePackFileName(name: string): string {
  const withoutTraversal = name.replace(/\.\./g, '').replace(/[\\/]+/g, '_').trim();
  const safe = withoutTraversal.replace(/[^a-zA-Z0-9._-]/g, '_') || 'asset';
  if (safe.length <= 128) {
    return safe;
  }
  const dotIdx = safe.lastIndexOf('.');
  if (dotIdx > 0 && safe.length - dotIdx <= 10) {
    const ext = safe.slice(dotIdx);
    return safe.slice(0, 128 - ext.length) + ext;
  }
  return safe.slice(0, 128);
}

function sanitizeIdentifier(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/^_+/, '');
  return (cleaned || 'sound_sticker_studio_pack').slice(0, 64);
}

export function buildContentsJson(
  pack: PackMetadata,
  opts: { isAnimated: boolean; hasSound: boolean; imageFile?: string; soundFile?: string }
): WhatsAppContentsManifest {
  const imageFile = sanitizePackFileName(opts.imageFile ?? 'sticker.webp');
  const soundFile = opts.hasSound ? sanitizePackFileName(opts.soundFile ?? 'sound.opus') : undefined;
  const emojis = pack.emojis.filter((e) => e.trim().length > 0).slice(0, 3);
  const sticker: WhatsAppStickerEntry = {
    image_file: imageFile,
    emojis: emojis.length > 0 ? emojis : ['🔊', '🎬'],
  };

  if (soundFile) {
    sticker.sound_file = soundFile;
  }

  return {
    android_play_store_link: '',
    ios_app_store_link: '',
    sticker_packs: [
      {
        identifier: sanitizeIdentifier(pack.identifier),
        name: (pack.name.trim() || 'My Sound Stickers').slice(0, 128),
        publisher: (pack.publisher.trim() || 'Sound Sticker Studio').slice(0, 128),
        tray_image_file: 'tray_image.png',
        image_data_version: '1',
        avoid_cache: false,
        animated_sticker_pack: opts.isAnimated,
        stickers: [sticker],
      },
    ],
  };
}

export function buildPackReadme(packName: string): string {
  const safeName = packName.trim() || 'My Sound Stickers';
  return [
    `WhatsApp Sound Sticker Pack: ${safeName}`,
    '================================================',
    '',
    'Included files:',
    '- sticker.webp   : 512x512 WhatsApp sticker (<= 500 KB animated / <= 100 KB static)',
    '- sound.opus     : Mono Ogg Opus audio track (<= 256 KB, <= 10s, WhatsApp granule-safe)',
    '- tray_image.png : 96x96 pack tray icon (<= 50 KB)',
    '- contents.json  : Official WhatsApp/stickers pack manifest',
    '',
    'Notes:',
    '- Requires WhatsApp Android 2.26.48.10+ or iOS 2.26.48.23+ for Sound Stickers.',
    '- Official native third-party WhatsApp sticker pack apps require at least 3 stickers',
    '  per pack when imported via Android ContentProvider or iOS UIPasteboard. You can',
    '  combine 3+ exported stickers into one contents.json pack, or use the WhatsApp-Ready',
    '  MP4 export with WhatsApp\'s built-in "Stickers -> Create" tool for instant 1-sticker import.',
    '',
  ].join('\n');
}
