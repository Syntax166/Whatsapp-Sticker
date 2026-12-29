import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import type { ExportArtifact, PackMetadata } from '../types/sticker';

interface ExportPanelProps {
  disabled: boolean;
  isExporting: boolean;
  progress: number;
  stage: string;
  error: string | null;
  mp4Artifact: ExportArtifact | null;
  zipArtifact: ExportArtifact | null;
  pack: PackMetadata;
  onChangePack: (pack: PackMetadata) => void;
  onExportMp4: () => void;
  onExportZip: () => void;
  onCancel: () => void;
}

function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function triggerDownload(artifact: ExportArtifact) {
  const a = document.createElement('a');
  a.href = artifact.url;
  a.download = artifact.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function shareArtifact(artifact: ExportArtifact): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  const mime = artifact.format === 'mp4' ? 'video/mp4' : 'application/zip';
  const file = new File([artifact.blob], artifact.filename, { type: mime });
  if (!navigator.canShare({ files: [file] })) {
    return false;
  }
  await navigator.share({
    title: 'WhatsApp Sound Sticker',
    files: [file],
  });
  return true;
}

export function ExportPanel({
  disabled,
  isExporting,
  progress,
  stage,
  error,
  mp4Artifact,
  zipArtifact,
  pack,
  onChangePack,
  onExportMp4,
  onExportZip,
  onCancel,
}: ExportPanelProps) {
  const [showPackSettings, setShowPackSettings] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  const canWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

  const handleShare = async (artifact: ExportArtifact) => {
    setShareError(null);
    try {
      const shared = await shareArtifact(artifact);
      if (!shared) {
        triggerDownload(artifact);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setShareError('Sharing cancelled or unsupported — downloading instead.');
      triggerDownload(artifact);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#222e35] bg-[#111b21] p-4 sm:p-5">
      <div className="space-y-2.5">
        <button
          type="button"
          disabled={disabled || isExporting}
          onClick={onExportMp4}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#00a884] px-4 py-3 text-sm font-semibold text-[#062018] shadow-sm transition hover:bg-[#06cf9c] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isExporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Film className="h-4 w-4" />
          )}
          Generate WhatsApp Video (MP4)
        </button>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={disabled || isExporting}
            onClick={onExportZip}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[#2a3942] bg-[#202c33] px-3.5 py-2.5 text-xs font-semibold text-[#e9edef] transition hover:border-[#00a884] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Archive className="h-4 w-4 text-[#25d366]" />
            Generate Official Pack (ZIP)
          </button>

          <button
            type="button"
            onClick={() => setShowPackSettings((v) => !v)}
            aria-label="Toggle pack metadata settings"
            className="flex min-h-11 items-center gap-1 rounded-xl border border-[#2a3942] bg-[#202c33] px-3 text-xs text-[#aebac1] hover:border-[#00a884] hover:text-white"
          >
            Pack Info
            {showPackSettings ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Optional Pack metadata editor for Official ZIP */}
      {showPackSettings && (
        <div className="grid gap-2.5 rounded-xl border border-[#222e35] bg-[#0b141a]/70 p-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pack-name" className="mb-1 block text-[11px] text-[#8696a0]">
              Pack name
            </label>
            <input
              id="pack-name"
              type="text"
              value={pack.name}
              onChange={(e) => onChangePack({ ...pack, name: e.target.value })}
              className="w-full rounded-lg border border-[#2a3942] bg-[#111b21] px-2.5 py-1.5 text-xs text-[#e9edef]"
            />
          </div>
          <div>
            <label htmlFor="pack-publisher" className="mb-1 block text-[11px] text-[#8696a0]">
              Author / Publisher
            </label>
            <input
              id="pack-publisher"
              type="text"
              value={pack.publisher}
              onChange={(e) => onChangePack({ ...pack, publisher: e.target.value })}
              className="w-full rounded-lg border border-[#2a3942] bg-[#111b21] px-2.5 py-1.5 text-xs text-[#e9edef]"
            />
          </div>
        </div>
      )}

      {/* Encoding progress bar */}
      {isExporting && (
        <div className="space-y-2 rounded-xl border border-[#00a884]/30 bg-[#00a884]/10 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#d9fdd3]">{stage}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[#25d366]">{progress}%</span>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-0.5 rounded-md bg-black/30 px-2 py-0.5 text-[11px] text-[#e9edef] hover:bg-rose-500/30"
              >
                <X className="h-3 w-3" />
                Cancel
              </button>
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-black/30">
            <div
              className="h-full rounded-full bg-[#25d366] transition-all duration-200"
              style={{ width: `${Math.max(4, progress)}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <p>{error}</p>
        </div>
      )}

      {shareError && <p className="text-xs text-amber-200">{shareError}</p>}

      {/* Finished artifacts */}
      {(mp4Artifact || zipArtifact) && (
        <div className="space-y-2.5">
          {[mp4Artifact, zipArtifact].filter(Boolean).map((artifact) => {
            const item = artifact!;
            return (
              <div
                key={item.format}
                className="space-y-2 rounded-xl border border-[#00a884]/40 bg-[#0b141a]/80 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#25d366]" />
                    <span className="text-xs font-semibold text-[#e9edef]">
                      {item.format === 'mp4' ? 'WhatsApp-Ready MP4' : 'Official Pack ZIP'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-md bg-[#202c33] px-2 py-0.5 text-[#aebac1]">
                      {formatKb(item.sizeBytes)}
                    </span>
                    <span className="rounded-md bg-[#202c33] px-2 py-0.5 text-[#aebac1]">
                      {item.durationSec}s
                    </span>
                    {item.webpSizeBytes !== undefined && (
                      <span className="rounded-md bg-[#00a884]/15 px-2 py-0.5 text-[#25d366]">
                        WebP {formatKb(item.webpSizeBytes)}
                      </span>
                    )}
                    {item.opusSizeBytes !== undefined && (
                      <span className="rounded-md bg-[#00a884]/15 px-2 py-0.5 text-[#25d366]">
                        Opus {formatKb(item.opusSizeBytes)}
                      </span>
                    )}
                  </div>
                </div>

                {item.warnings.map((w, idx) => (
                  <p key={idx} className="text-[11px] text-amber-200">
                    ⚠ {w}
                  </p>
                ))}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => triggerDownload(item)}
                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#25d366] px-3 py-2 text-xs font-semibold text-[#062018] hover:bg-[#3ee07c]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download {item.format.toUpperCase()}
                  </button>
                  {canWebShare && (
                    <button
                      type="button"
                      onClick={() => handleShare(item)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#2a3942] bg-[#202c33] px-3 py-2 text-xs font-semibold text-[#e9edef] hover:border-[#00a884]"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share / Save
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3-step WhatsApp native import guide */}
      <div className="rounded-xl border border-[#222e35] bg-[#0b141a]/60 p-3.5">
        <p className="text-xs font-semibold text-[#e9edef]">How to add to WhatsApp (no login)</p>
        <ol className="mt-2 space-y-1.5 text-xs text-[#8696a0]">
          <li>
            <span className="font-semibold text-[#25d366]">1.</span> Save the exported{' '}
            <strong className="text-[#d1d7db]">MP4</strong> to your phone gallery.
          </li>
          <li>
            <span className="font-semibold text-[#25d366]">2.</span> Open any WhatsApp chat → tap{' '}
            <strong className="text-[#d1d7db]">Stickers → Create</strong> → pick the saved video.
          </li>
          <li>
            <span className="font-semibold text-[#25d366]">3.</span> Keep{' '}
            <strong className="text-[#d1d7db]">Original Sound</strong> on → tap{' '}
            <strong className="text-[#d1d7db]">Send</strong>, then long-press to{' '}
            <strong className="text-[#d1d7db]">Add to Favorites</strong>.
          </li>
        </ol>
      </div>
    </div>
  );
}
