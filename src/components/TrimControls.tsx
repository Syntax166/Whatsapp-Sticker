import { Clock, Scissors } from 'lucide-react';
import type { MediaAsset, PlaybackSpeed, TrimConfig } from '../types/sticker';
import { clampTrimRange, MAX_STICKER_DURATION } from '../lib/ffmpegArgs';

interface TrimControlsProps {
  media: MediaAsset;
  trim: TrimConfig;
  speed: PlaybackSpeed;
  onChange: (trim: TrimConfig) => void;
}

export function TrimControls({ media, trim, speed, onChange }: TrimControlsProps) {
  const maxDuration = media.kind === 'image' ? MAX_STICKER_DURATION : media.duration;
  const finalDuration = Math.min(MAX_STICKER_DURATION, trim.duration / (speed || 1));

  const applyPreset = (len: number) => {
    if (media.kind === 'image') {
      const clamped = Math.max(1, Math.min(MAX_STICKER_DURATION, len));
      onChange({ start: 0, end: clamped, duration: clamped });
      return;
    }
    onChange(clampTrimRange(trim.start, trim.start + len, media.duration, MAX_STICKER_DURATION));
  };

  if (media.kind === 'image') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-[#e9edef]">
            <Clock className="h-4 w-4 text-[#25d366]" />
            Sticker Length (Static Photo)
          </div>
          <span className="rounded-full bg-[#00a884]/15 px-2.5 py-0.5 text-xs font-semibold text-[#25d366]">
            {trim.duration.toFixed(1)}s
          </span>
        </div>

        <div>
          <label htmlFor="photo-duration" className="mb-1.5 flex justify-between text-xs text-[#8696a0]">
            <span>Duration for audio / MP4 video</span>
            <span>{trim.duration.toFixed(1)}s / 10s max</span>
          </label>
          <input
            id="photo-duration"
            type="range"
            min={1}
            max={MAX_STICKER_DURATION}
            step={0.5}
            value={trim.duration}
            onChange={(e) => {
              const v = Number(e.target.value);
              onChange({ start: 0, end: v, duration: v });
            }}
            className="w-full accent-[#00a884]"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {[3, 5, 10].map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => applyPreset(sec)}
              className="min-h-10 rounded-lg border border-[#2a3942] bg-[#202c33] px-3 py-1.5 text-xs font-medium text-[#e9edef] transition hover:border-[#00a884]"
            >
              {sec}s
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-[#e9edef]">
          <Scissors className="h-4 w-4 text-[#25d366]" />
          Trim Clip
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full bg-[#00a884]/15 px-2.5 py-0.5 font-semibold text-[#25d366]">
            {trim.duration.toFixed(1)}s clip
          </span>
          {speed !== 1 && (
            <span className="rounded-full bg-[#202c33] px-2.5 py-0.5 text-[#8696a0]">
              → {finalDuration.toFixed(1)}s at {speed}×
            </span>
          )}
        </div>
      </div>

      {/* Visual timeline bar */}
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-[#202c33]">
        <div
          className="absolute top-0 bottom-0 rounded-full bg-gradient-to-r from-[#00a884] to-[#25d366]"
          style={{
            left: `${(trim.start / Math.max(0.1, maxDuration)) * 100}%`,
            width: `${(trim.duration / Math.max(0.1, maxDuration)) * 100}%`,
          }}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="trim-start" className="mb-1 flex justify-between text-xs text-[#8696a0]">
            <span>Start time</span>
            <span className="font-mono text-[#e9edef]">{trim.start.toFixed(1)}s</span>
          </label>
          <input
            id="trim-start"
            type="range"
            min={0}
            max={Math.max(0.3, maxDuration - 0.3)}
            step={0.1}
            value={trim.start}
            onChange={(e) => {
              const nextStart = Number(e.target.value);
              const desiredEnd = Math.max(nextStart + 0.3, Math.min(trim.end, nextStart + MAX_STICKER_DURATION));
              onChange(clampTrimRange(nextStart, desiredEnd, media.duration, MAX_STICKER_DURATION));
            }}
            className="w-full accent-[#00a884]"
          />
        </div>

        <div>
          <label htmlFor="trim-end" className="mb-1 flex justify-between text-xs text-[#8696a0]">
            <span>End time</span>
            <span className="font-mono text-[#e9edef]">{trim.end.toFixed(1)}s</span>
          </label>
          <input
            id="trim-end"
            type="range"
            min={0.3}
            max={maxDuration}
            step={0.1}
            value={trim.end}
            onChange={(e) => {
              const nextEnd = Number(e.target.value);
              const nextStart =
                nextEnd - trim.start > MAX_STICKER_DURATION
                  ? nextEnd - MAX_STICKER_DURATION
                  : Math.min(trim.start, nextEnd - 0.3);
              onChange(clampTrimRange(nextStart, nextEnd, media.duration, MAX_STICKER_DURATION));
            }}
            className="w-full accent-[#25d366]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[#8696a0]">Quick length:</span>
        {[
          { label: '3s Punchy', sec: 3 },
          { label: '5s WhatsApp Sweet Spot', sec: 5 },
          { label: '10s Max', sec: 10 },
        ].map((preset) => (
          <button
            key={preset.sec}
            type="button"
            onClick={() => applyPreset(preset.sec)}
            className="min-h-10 rounded-lg border border-[#2a3942] bg-[#202c33] px-3 py-1.5 text-xs font-medium text-[#e9edef] transition hover:border-[#00a884] hover:bg-[#25353d]"
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}
