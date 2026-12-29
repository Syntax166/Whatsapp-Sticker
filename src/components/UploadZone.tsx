import { useRef, useState, type DragEvent } from 'react';
import { AlertTriangle, Film, Image as ImageIcon, RefreshCw, Upload } from 'lucide-react';
import type { MediaAsset } from '../types/sticker';

const LARGE_FILE_BYTES = 50 * 1024 * 1024;

interface UploadZoneProps {
  media: MediaAsset | null;
  onSelectFile: (file: File) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadZone({ media, onSelectFile }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const isLarge = Boolean(media && media.sizeBytes > LARGE_FILE_BYTES);

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        id="media-upload-input"
        aria-label="Upload video or photo"
        type="file"
        accept="video/*,image/*"
        className="sr-only"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {!media ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`group cursor-pointer rounded-2xl border-2 border-dashed p-8 sm:p-12 text-center transition-all ${
            dragging
              ? 'border-[#25d366] bg-[#00a884]/15 scale-[1.01]'
              : 'border-[#2a3942] bg-[#111b21] hover:border-[#00a884]/80 hover:bg-[#16232b]'
          }`}
        >
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#00a884]/15 text-[#25d366] transition-transform group-hover:scale-105">
            <Upload className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold text-[#e9edef]">
            Drop a video or photo to start
          </h2>
          <p className="mt-1.5 text-sm text-[#8696a0]">
            MP4, MOV, WebM, PNG, JPG, or WebP · Stays 100% on your device
          </p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#00a884] px-5 py-2.5 text-sm font-semibold text-[#062018] shadow-sm transition group-hover:bg-[#06cf9c]">
            Choose Video or Photo
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222e35] bg-[#111b21] px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00a884]/15 text-[#25d366]">
              {media.kind === 'video' ? (
                <Film className="h-5 w-5" />
              ) : (
                <ImageIcon className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[#e9edef]">{media.file.name}</p>
              <p className="text-xs text-[#8696a0]">
                {media.kind === 'video'
                  ? `${media.width}×${media.height} · ${media.duration.toFixed(1)}s · ${formatBytes(media.sizeBytes)}`
                  : `Static image · ${media.width}×${media.height} · ${formatBytes(media.sizeBytes)}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#2a3942] bg-[#202c33] px-3 py-2 text-xs font-medium text-[#e9edef] transition hover:border-[#00a884] hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Replace
          </button>
        </div>
      )}

      {isLarge && media && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p>
            <strong className="font-semibold">Large file ({formatBytes(media.sizeBytes)}):</strong>{' '}
            Browser encoding can take 10–25s on phones. Trimming to 3–5 seconds keeps it fast and smooth.
          </p>
        </div>
      )}
    </div>
  );
}
