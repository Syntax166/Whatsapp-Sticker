import { Type } from 'lucide-react';
import type { CaptionConfig } from '../types/sticker';

interface CaptionControlsProps {
  caption: CaptionConfig;
  onChange: (caption: CaptionConfig) => void;
}

const TEXT_COLORS = ['#ffffff', '#ffe600', '#25d366', '#ff4d6d', '#38bdf8'];
const QUICK_EMOJIS = ['😂', '🔊', '💀', '🔥', '😭', '👀'];

export function CaptionControls({ caption, onChange }: CaptionControlsProps) {
  const update = (patch: Partial<CaptionConfig>) => onChange({ ...caption, ...patch });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium text-[#e9edef]">
        <Type className="h-4 w-4 text-[#25d366]" />
        Meme / Sticker Captions
      </div>

      <div className="space-y-3">
        <div>
          <label htmlFor="top-caption-input" className="mb-1 block text-xs text-[#8696a0]">
            Top caption
          </label>
          <input
            id="top-caption-input"
            type="text"
            maxLength={60}
            placeholder="e.g. WAIT FOR IT"
            value={caption.topText}
            onChange={(e) => update({ topText: e.target.value })}
            className="w-full rounded-xl border border-[#2a3942] bg-[#0b141a] px-3.5 py-2.5 text-sm text-[#e9edef] placeholder:text-[#667781] focus:border-[#00a884] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="bottom-caption-input" className="mb-1 block text-xs text-[#8696a0]">
            Bottom caption
          </label>
          <input
            id="bottom-caption-input"
            type="text"
            maxLength={60}
            placeholder="e.g. SOUND ON 🔊"
            value={caption.bottomText}
            onChange={(e) => update({ bottomText: e.target.value })}
            className="w-full rounded-xl border border-[#2a3942] bg-[#0b141a] px-3.5 py-2.5 text-sm text-[#e9edef] placeholder:text-[#667781] focus:border-[#00a884] focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#8696a0]">Add emoji:</span>
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => update({ bottomText: `${caption.bottomText}${em}`.slice(0, 60) })}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#2a3942] bg-[#202c33] text-sm hover:border-[#00a884]"
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="caption-size" className="mb-1 flex justify-between text-xs text-[#8696a0]">
            <span>Font size</span>
            <span className="font-mono text-[#e9edef]">{caption.fontSize}px</span>
          </label>
          <input
            id="caption-size"
            type="range"
            min={28}
            max={64}
            step={2}
            value={caption.fontSize}
            onChange={(e) => update({ fontSize: Number(e.target.value) })}
            className="w-full accent-[#00a884]"
          />
        </div>

        <label className="flex min-h-10 cursor-pointer items-center justify-between rounded-xl border border-[#222e35] bg-[#202c33]/50 px-3 py-2">
          <span className="text-xs font-medium text-[#e9edef]">Black text outline</span>
          <input
            type="checkbox"
            checked={caption.strokeEnabled}
            onChange={(e) => update({ strokeEnabled: e.target.checked })}
            className="h-4 w-4 accent-[#00a884]"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[#8696a0]">Text color:</span>
        {TEXT_COLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            aria-label={`Select text color ${hex}`}
            onClick={() => update({ textColor: hex })}
            className={`h-7 w-7 rounded-full border-2 transition ${
              caption.textColor.toLowerCase() === hex
                ? 'border-[#25d366] scale-110'
                : 'border-[#3b4a54]'
            }`}
            style={{ backgroundColor: hex }}
          />
        ))}
        <input
          type="color"
          aria-label="Custom caption text color"
          value={caption.textColor}
          onChange={(e) => update({ textColor: e.target.value })}
          className="h-7 w-7 cursor-pointer rounded bg-transparent"
        />
      </div>
    </div>
  );
}
