import { Circle, Crop, Info, RotateCcw, Square } from 'lucide-react';
import type { FrameConfig, FrameMode, StickerShape } from '../types/sticker';

interface FrameControlsProps {
  frame: FrameConfig;
  onChange: (frame: FrameConfig) => void;
}

const BG_SWATCHES = ['#0b141a', '#ffffff', '#00a884', '#1f2c34', '#000000'];

export function FrameControls({ frame, onChange }: FrameControlsProps) {
  const update = (patch: Partial<FrameConfig>) => onChange({ ...frame, ...patch });

  return (
    <div className="space-y-5">
      {/* Framing mode */}
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium text-[#e9edef]">
          <Crop className="h-4 w-4 text-[#25d366]" />
          Square Framing (512×512)
        </p>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'fill', label: 'Fill & Crop' },
              { id: 'fit-blur', label: 'Fit + Blur' },
              { id: 'fit-solid', label: 'Fit + Color' },
            ] as Array<{ id: FrameMode; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => update({ mode: item.id })}
              className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                frame.mode === item.id
                  ? 'border-[#00a884] bg-[#00a884]/15 text-[#25d366]'
                  : 'border-[#2a3942] bg-[#202c33] text-[#d1d7db] hover:border-[#3b4a54]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pan & Zoom when Fill is active */}
      {frame.mode === 'fill' && (
        <div className="space-y-3 rounded-xl border border-[#222e35] bg-[#0b141a]/60 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#d1d7db]">Zoom & Position</span>
            <button
              type="button"
              onClick={() => update({ zoom: 1, offsetX: 0, offsetY: 0 })}
              className="inline-flex items-center gap-1 text-xs text-[#8696a0] hover:text-[#25d366]"
            >
              <RotateCcw className="h-3 w-3" />
              Center
            </button>
          </div>

          <div>
            <label htmlFor="frame-zoom" className="mb-1 flex justify-between text-xs text-[#8696a0]">
              <span>Zoom</span>
              <span className="font-mono text-[#e9edef]">{frame.zoom.toFixed(2)}×</span>
            </label>
            <input
              id="frame-zoom"
              type="range"
              min={1}
              max={2.5}
              step={0.05}
              value={frame.zoom}
              onChange={(e) => update({ zoom: Number(e.target.value) })}
              className="w-full accent-[#00a884]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="frame-x" className="mb-1 flex justify-between text-xs text-[#8696a0]">
                <span>Horizontal</span>
                <span className="font-mono text-[#e9edef]">{Math.round(frame.offsetX * 100)}%</span>
              </label>
              <input
                id="frame-x"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={frame.offsetX}
                onChange={(e) => update({ offsetX: Number(e.target.value) })}
                className="w-full accent-[#00a884]"
              />
            </div>
            <div>
              <label htmlFor="frame-y" className="mb-1 flex justify-between text-xs text-[#8696a0]">
                <span>Vertical</span>
                <span className="font-mono text-[#e9edef]">{Math.round(frame.offsetY * 100)}%</span>
              </label>
              <input
                id="frame-y"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={frame.offsetY}
                onChange={(e) => update({ offsetY: Number(e.target.value) })}
                className="w-full accent-[#00a884]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Sticker Shape */}
      <div className="space-y-2">
        <p className="text-sm font-medium text-[#e9edef]">Sticker Shape</p>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'square', label: 'Square', icon: <Square className="h-3.5 w-3.5" /> },
              {
                id: 'rounded',
                label: 'Rounded',
                icon: <span className="h-3.5 w-3.5 rounded-[4px] border-2 border-current" />,
              },
              { id: 'circle', label: 'Circle', icon: <Circle className="h-3.5 w-3.5" /> },
            ] as Array<{ id: StickerShape; label: string; icon: React.ReactNode }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => update({ shape: item.id })}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                frame.shape === item.id
                  ? 'border-[#00a884] bg-[#00a884]/15 text-[#25d366]'
                  : 'border-[#2a3942] bg-[#202c33] text-[#d1d7db] hover:border-[#3b4a54]'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>

        {frame.shape !== 'square' && (
          <div className="flex items-start gap-2 rounded-xl border border-[#2a3942] bg-[#202c33]/70 px-3 py-2 text-xs text-[#aebac1]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#25d366]" />
            <p>
              Official WebP pack keeps <strong>true transparent corners</strong>. MP4 export fills
              outer corners with your background color below.
            </p>
          </div>
        )}
      </div>

      {/* Background / corner color */}
      {(frame.mode === 'fit-solid' || frame.shape !== 'square') && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8696a0]">
            {frame.mode === 'fit-solid' ? 'Background & corner color' : 'MP4 corner background color'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {BG_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Select background ${hex}`}
                onClick={() => update({ bgColor: hex })}
                className={`h-8 w-8 rounded-full border-2 transition ${
                  frame.bgColor.toLowerCase() === hex
                    ? 'border-[#25d366] scale-110'
                    : 'border-[#3b4a54]'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a3942] bg-[#202c33] px-2.5 py-1.5 text-xs text-[#d1d7db]">
              <span>Custom</span>
              <input
                type="color"
                value={frame.bgColor}
                onChange={(e) => update({ bgColor: e.target.value })}
                className="h-5 w-5 cursor-pointer bg-transparent"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
