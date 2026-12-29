import { describe, it, expect } from 'vitest';
import { sanitizePackFileName, buildContentsJson, buildPackReadme } from '../src/lib/packManifest';

describe('sanitizePackFileName', () => {
  it('strips path traversal, slashes, and enforces <= 128 chars', () => {
    expect(sanitizePackFileName('../../evil/name.opus')).not.toContain('..');
    expect(sanitizePackFileName('../../evil/name.opus')).not.toContain('/');
    expect(sanitizePackFileName('a'.repeat(160) + '.opus').length).toBeLessThanOrEqual(128);
  });
});

describe('buildContentsJson', () => {
  it('builds animated sound sticker manifest with tray_image.png and sound_file', () => {
    const manifest = buildContentsJson(
      {
        identifier: 'my_pack_1',
        name: 'Meme Pack',
        publisher: 'Irfan',
        emojis: ['🔊', '😂'],
      },
      { isAnimated: true, hasSound: true }
    );

    expect(manifest.sticker_packs).toHaveLength(1);
    const pack = manifest.sticker_packs[0];
    expect(pack.animated_sticker_pack).toBe(true);
    expect(pack.tray_image_file).toBe('tray_image.png');
    expect(pack.stickers[0].image_file).toBe('sticker.webp');
    expect(pack.stickers[0].sound_file).toBe('sound.opus');
    expect(pack.stickers[0].emojis).toEqual(['🔊', '😂']);
  });

  it('builds static manifest with animated_sticker_pack: false and omits sound_file when silent', () => {
    const manifest = buildContentsJson(
      {
        identifier: '  ',
        name: '',
        publisher: '',
        emojis: [],
      },
      { isAnimated: false, hasSound: false }
    );

    const pack = manifest.sticker_packs[0];
    expect(pack.animated_sticker_pack).toBe(false);
    expect(pack.identifier.length).toBeGreaterThan(0);
    expect(pack.name).toBe('My Sound Stickers');
    expect(pack.stickers[0].sound_file).toBeUndefined();
    expect(pack.stickers[0].emojis.length).toBeGreaterThan(0);
  });
});

describe('buildPackReadme', () => {
  it('mentions WhatsApp native >= 3 stickers rule for third-party pack apps', () => {
    const text = buildPackReadme('Meme Pack');
    expect(text).toContain('Meme Pack');
    expect(text).toContain('3');
  });
});
