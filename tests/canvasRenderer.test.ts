import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  wrapCaptionLines,
  hasCaptionContent,
  renderCaptionOverlayPng,
  renderShapeMaskPng,
  renderCornerMattePng,
  renderTrayIconPng,
} from '../src/lib/canvasRenderer';
import type { CaptionConfig } from '../src/types/sticker';

function createMockCanvasContext() {
  return {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    rect: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    fill: vi.fn(),
    strokeText: vi.fn(),
    fillText: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clip: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineJoin: 'round',
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
  };
}

describe('wrapCaptionLines & hasCaptionContent', () => {
  it('wraps long text cleanly across lines without dropping words', () => {
    const lines = wrapCaptionLines('WHEN THE CODE COMPILES ON FIRST TRY', 16);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.join(' ')).toBe('WHEN THE CODE COMPILES ON FIRST TRY');
  });

  it('detects whether caption has visible text', () => {
    const empty: CaptionConfig = {
      topText: '   ',
      bottomText: '',
      textColor: '#ffffff',
      strokeEnabled: true,
      fontSize: 44,
    };
    expect(hasCaptionContent(empty)).toBe(false);
    expect(hasCaptionContent({ ...empty, bottomText: 'BOOM 🔊' })).toBe(true);
  });
});

describe('canvas PNG renderers', () => {
  let mockCtx: ReturnType<typeof createMockCanvasContext>;
  let createdCanvases: Array<{ width: number; height: number }>;

  beforeEach(() => {
    mockCtx = createMockCanvasContext();
    createdCanvases = [];
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') {
        const fakeCanvas = {
          width: 0,
          height: 0,
          getContext: () => mockCtx,
          toBlob: (cb: (blob: Blob | null) => void) => {
            cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
          },
        };
        createdCanvases.push(fakeCanvas);
        return fakeCanvas as unknown as HTMLElement;
      }
      return Document.prototype.createElement.call(document, tagName);
    }) as typeof document.createElement);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null for blank captions and renders 512x512 PNG for non-empty captions', async () => {
    const blank: CaptionConfig = {
      topText: '',
      bottomText: '',
      textColor: '#ffffff',
      strokeEnabled: true,
      fontSize: 44,
    };
    expect(await renderCaptionOverlayPng(blank)).toBeNull();

    const bytes = await renderCaptionOverlayPng({
      ...blank,
      topText: 'WAIT FOR IT 😂',
      bottomText: 'SOUND ON',
    });
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes!.length).toBeGreaterThan(0);
    expect(createdCanvases[0].width).toBe(512);
    expect(createdCanvases[0].height).toBe(512);
    expect(mockCtx.strokeText).toHaveBeenCalled();
    expect(mockCtx.fillText).toHaveBeenCalled();
  });

  it('skips mask and matte for square shape and generates 512x512 PNGs for rounded/circle', async () => {
    expect(await renderShapeMaskPng('square')).toBeNull();
    expect(await renderCornerMattePng('square', '#0b141a')).toBeNull();

    const circleMask = await renderShapeMaskPng('circle');
    expect(circleMask).toBeInstanceOf(Uint8Array);
    expect(mockCtx.arc).toHaveBeenCalled();

    const roundedMatte = await renderCornerMattePng('rounded', '#112233');
    expect(roundedMatte).toBeInstanceOf(Uint8Array);
    expect(mockCtx.fill).toHaveBeenCalledWith('evenodd');
  });

  it('renders a 96x96 tray_image.png fallback when no media element is provided', async () => {
    const tray = await renderTrayIconPng(null, '#00a884');
    expect(tray).toBeInstanceOf(Uint8Array);
    expect(createdCanvases[0].width).toBe(96);
    expect(createdCanvases[0].height).toBe(96);
  });
});
