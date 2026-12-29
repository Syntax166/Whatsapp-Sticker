import type { CaptionConfig, StickerShape } from '../types/sticker';
import { STICKER_SIZE } from './ffmpegArgs';

const TRAY_SIZE = 96;
const ROUNDED_RADIUS = 96;

export function hasCaptionContent(caption: CaptionConfig): boolean {
  return caption.topText.trim().length > 0 || caption.bottomText.trim().length > 0;
}

export function wrapCaptionLines(text: string, maxCharsPerLine: number = 18): string[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return [];
  }

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if ((current + ' ' + word).length <= maxCharsPerLine) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines.slice(0, 3);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) {
        resolve(result);
      } else {
        reject(new Error('Failed to encode canvas as PNG'));
      }
    }, 'image/png');
  });

  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    return new Uint8Array(buffer);
  }

  const readerBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read PNG blob'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(readerBuffer);
}

function createCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  return { canvas, ctx };
}

export async function renderCaptionOverlayPng(caption: CaptionConfig): Promise<Uint8Array | null> {
  if (!hasCaptionContent(caption)) {
    return null;
  }

  const { canvas, ctx } = createCanvas(STICKER_SIZE);
  ctx.clearRect(0, 0, STICKER_SIZE, STICKER_SIZE);

  const fontSize = Math.max(24, Math.min(68, Math.round(caption.fontSize || 44)));
  const maxChars = Math.max(10, Math.round(760 / fontSize));
  const lineHeight = Math.round(fontSize * 1.16);

  ctx.font = `900 ${fontSize}px Impact, "Arial Black", "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(6, Math.round(fontSize * 0.16));
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = caption.textColor || '#ffffff';

  const drawLines = (lines: string[], startY: number) => {
    lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;
      if (caption.strokeEnabled) {
        ctx.strokeText(line, STICKER_SIZE / 2, y);
      }
      ctx.fillText(line, STICKER_SIZE / 2, y);
    });
  };

  const topLines = wrapCaptionLines(caption.topText, maxChars);
  if (topLines.length > 0) {
    drawLines(topLines, 44 + fontSize * 0.35);
  }

  const bottomLines = wrapCaptionLines(caption.bottomText, maxChars);
  if (bottomLines.length > 0) {
    const blockHeight = (bottomLines.length - 1) * lineHeight;
    drawLines(bottomLines, STICKER_SIZE - 44 - fontSize * 0.35 - blockHeight);
  }

  return canvasToPngBytes(canvas);
}

export async function renderShapeMaskPng(shape: StickerShape): Promise<Uint8Array | null> {
  if (shape === 'square') {
    return null;
  }

  const { canvas, ctx } = createCanvas(STICKER_SIZE);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, STICKER_SIZE, STICKER_SIZE);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(STICKER_SIZE / 2, STICKER_SIZE / 2, STICKER_SIZE / 2, 0, Math.PI * 2);
  } else {
    drawRoundedRectPath(ctx, 0, 0, STICKER_SIZE, STICKER_SIZE, ROUNDED_RADIUS);
  }
  ctx.fill();

  return canvasToPngBytes(canvas);
}

export async function renderCornerMattePng(
  shape: StickerShape,
  bgColor: string
): Promise<Uint8Array | null> {
  if (shape === 'square') {
    return null;
  }

  const { canvas, ctx } = createCanvas(STICKER_SIZE);
  ctx.clearRect(0, 0, STICKER_SIZE, STICKER_SIZE);

  ctx.fillStyle = bgColor || '#0b141a';
  ctx.beginPath();
  ctx.rect(0, 0, STICKER_SIZE, STICKER_SIZE);
  if (shape === 'circle') {
    ctx.arc(STICKER_SIZE / 2, STICKER_SIZE / 2, STICKER_SIZE / 2, 0, Math.PI * 2);
  } else {
    drawRoundedRectPath(ctx, 0, 0, STICKER_SIZE, STICKER_SIZE, ROUNDED_RADIUS);
  }
  ctx.fill('evenodd');

  return canvasToPngBytes(canvas);
}

export async function renderTrayIconPng(
  source: HTMLVideoElement | HTMLImageElement | null,
  bgColor: string = '#00a884'
): Promise<Uint8Array> {
  const { canvas, ctx } = createCanvas(TRAY_SIZE);
  ctx.fillStyle = bgColor || '#00a884';
  ctx.fillRect(0, 0, TRAY_SIZE, TRAY_SIZE);

  if (source) {
    const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
    const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
    if (srcW > 0 && srcH > 0) {
      const side = Math.min(srcW, srcH);
      const sx = (srcW - side) / 2;
      const sy = (srcH - side) / 2;
      ctx.save();
      ctx.beginPath();
      drawRoundedRectPath(ctx, 0, 0, TRAY_SIZE, TRAY_SIZE, 20);
      ctx.clip();
      ctx.drawImage(source, sx, sy, side, side, 0, 0, TRAY_SIZE, TRAY_SIZE);
      ctx.restore();
    }
  }

  return canvasToPngBytes(canvas);
}
