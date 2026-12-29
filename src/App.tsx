import { useCallback, useEffect, useRef, useState } from 'react';
import { Crop, Lock, Scissors, Sparkles, Type, Volume2 } from 'lucide-react';
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_CAPTION_CONFIG,
  DEFAULT_FRAME_CONFIG,
  DEFAULT_PACK_METADATA,
  type AudioConfig,
  type CaptionConfig,
  type CustomAudioAsset,
  type ExportArtifact,
  type FrameConfig,
  type MediaAsset,
  type PackMetadata,
  type StickerProjectState,
  type TrimConfig,
} from './types/sticker';
import { clampTrimRange, MAX_STICKER_DURATION } from './lib/ffmpegArgs';
import { ffmpegService } from './lib/ffmpegService';
import { UploadZone } from './components/UploadZone';
import { TrimControls } from './components/TrimControls';
import { FrameControls } from './components/FrameControls';
import { AudioControls } from './components/AudioControls';
import { CaptionControls } from './components/CaptionControls';
import { WhatsAppPreview } from './components/WhatsAppPreview';
import { ExportPanel } from './components/ExportPanel';

type EditorTab = 'clip' | 'frame' | 'audio' | 'text';

const TABS: Array<{ id: EditorTab; label: string; icon: React.ReactNode }> = [
  { id: 'clip', label: 'Clip', icon: <Scissors className="h-3.5 w-3.5" /> },
  { id: 'frame', label: 'Frame', icon: <Crop className="h-3.5 w-3.5" /> },
  { id: 'audio', label: 'Audio', icon: <Volume2 className="h-3.5 w-3.5" /> },
  { id: 'text', label: 'Text', icon: <Type className="h-3.5 w-3.5" /> },
];

function detectVideoHasAudio(video: HTMLVideoElement): boolean {
  const v = video as HTMLVideoElement & {
    mozHasAudio?: boolean;
    webkitAudioDecodedByteCount?: number;
    audioTracks?: { length: number };
  };
  if (typeof v.mozHasAudio === 'boolean') return v.mozHasAudio;
  if (v.audioTracks && typeof v.audioTracks.length === 'number') return v.audioTracks.length > 0;
  return true; // FFmpeg probe confirms authoritatively on export
}

export default function App() {
  const [media, setMedia] = useState<MediaAsset | null>(null);
  const [customAudio, setCustomAudio] = useState<CustomAudioAsset | null>(null);
  const [trim, setTrim] = useState<TrimConfig>({ start: 0, end: 5, duration: 5 });
  const [frame, setFrame] = useState<FrameConfig>(DEFAULT_FRAME_CONFIG);
  const [audio, setAudio] = useState<AudioConfig>(DEFAULT_AUDIO_CONFIG);
  const [caption, setCaption] = useState<CaptionConfig>(DEFAULT_CAPTION_CONFIG);
  const [pack, setPack] = useState<PackMetadata>(DEFAULT_PACK_METADATA);
  const [activeTab, setActiveTab] = useState<EditorTab>('clip');

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [mp4Artifact, setMp4Artifact] = useState<ExportArtifact | null>(null);
  const [zipArtifact, setZipArtifact] = useState<ExportArtifact | null>(null);

  const mediaElementRef = useRef<HTMLVideoElement | HTMLImageElement | null>(null);
  const exportRunIdRef = useRef<number>(0);
  const mediaUrlRef = useRef<string | null>(null);
  const customAudioUrlRef = useRef<string | null>(null);
  const mp4UrlRef = useRef<string | null>(null);
  const zipUrlRef = useRef<string | null>(null);

  const clearExports = useCallback(() => {
    if (mp4UrlRef.current) {
      URL.revokeObjectURL(mp4UrlRef.current);
      mp4UrlRef.current = null;
    }
    if (zipUrlRef.current) {
      URL.revokeObjectURL(zipUrlRef.current);
      zipUrlRef.current = null;
    }
    setMp4Artifact(null);
    setZipArtifact(null);
    setExportError(null);
  }, []);

  // Revoke all object URLs on unmount
  useEffect(() => {
    return () => {
      if (mediaUrlRef.current) URL.revokeObjectURL(mediaUrlRef.current);
      if (customAudioUrlRef.current) URL.revokeObjectURL(customAudioUrlRef.current);
      if (mp4UrlRef.current) URL.revokeObjectURL(mp4UrlRef.current);
      if (zipUrlRef.current) URL.revokeObjectURL(zipUrlRef.current);
    };
  }, []);

  const handleSelectFile = useCallback(
    (file: File) => {
      clearExports();
      if (mediaUrlRef.current) {
        URL.revokeObjectURL(mediaUrlRef.current);
      }

      const url = URL.createObjectURL(file);
      mediaUrlRef.current = url;
      const isImage = file.type.startsWith('image/');

      if (isImage) {
        const fallbackAsset: MediaAsset = {
          file,
          url,
          kind: 'image',
          width: 512,
          height: 512,
          duration: 5,
          hasAudio: false,
          sizeBytes: file.size,
        };
        setMedia(fallbackAsset);
        setTrim({ start: 0, end: 5, duration: 5 });
        setAudio((prev) => ({
          ...prev,
          source: prev.source === 'original' ? 'record' : prev.source,
        }));

        const img = new Image();
        img.onload = () => {
          setMedia((cur) =>
            cur && cur.url === url
              ? { ...cur, width: img.naturalWidth || 512, height: img.naturalHeight || 512 }
              : cur
          );
        };
        img.src = url;
        return;
      }

      const fallbackVideo: MediaAsset = {
        file,
        url,
        kind: 'video',
        width: 1280,
        height: 720,
        duration: 5,
        hasAudio: true,
        sizeBytes: file.size,
      };
      setMedia(fallbackVideo);
      setTrim({ start: 0, end: 5, duration: 5 });
      setAudio((prev) => ({ ...prev, source: 'original' }));

      const vid = document.createElement('video');
      vid.preload = 'metadata';
      vid.src = url;
      vid.onloadedmetadata = () => {
        const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
        const clamped = clampTrimRange(0, Math.min(5, dur), dur, MAX_STICKER_DURATION);
        setMedia((cur) =>
          cur && cur.url === url
            ? {
                ...cur,
                width: vid.videoWidth || 1280,
                height: vid.videoHeight || 720,
                duration: dur,
                hasAudio: detectVideoHasAudio(vid),
              }
            : cur
        );
        setTrim(clamped);
      };
    },
    [clearExports]
  );

  const handleSetCustomAudio = useCallback(
    (asset: CustomAudioAsset | null, mode: 'record' | 'upload') => {
      clearExports();
      if (customAudioUrlRef.current && customAudioUrlRef.current !== asset?.url) {
        URL.revokeObjectURL(customAudioUrlRef.current);
      }
      customAudioUrlRef.current = asset?.url ?? null;
      setCustomAudio(asset);
      setAudio((prev) => ({ ...prev, source: mode, customOffsetSec: 0 }));
    },
    [clearExports]
  );

  const project: StickerProjectState = {
    media,
    customAudio,
    trim,
    frame,
    audio,
    caption,
    pack,
  };

  const runExport = async (format: 'mp4' | 'zip') => {
    if (!media) return;
    const runId = ++exportRunIdRef.current;
    setIsExporting(true);
    setProgress(5);
    setStage('Starting…');
    setExportError(null);

    try {
      const artifact =
        format === 'mp4'
          ? await ffmpegService.exportMp4(project, mediaElementRef.current, (pct, msg) => {
              if (exportRunIdRef.current !== runId) return;
              setProgress(pct);
              setStage(msg);
            })
          : await ffmpegService.exportOfficialPackZip(project, mediaElementRef.current, (pct, msg) => {
              if (exportRunIdRef.current !== runId) return;
              setProgress(pct);
              setStage(msg);
            });

      if (exportRunIdRef.current !== runId) {
        URL.revokeObjectURL(artifact.url);
        return;
      }

      if (format === 'mp4') {
        if (mp4UrlRef.current) URL.revokeObjectURL(mp4UrlRef.current);
        mp4UrlRef.current = artifact.url;
        setMp4Artifact(artifact);
      } else {
        if (zipUrlRef.current) URL.revokeObjectURL(zipUrlRef.current);
        zipUrlRef.current = artifact.url;
        setZipArtifact(artifact);
      }
    } catch (err) {
      if (exportRunIdRef.current !== runId) return;
      setExportError(err instanceof Error ? err.message : 'Export failed. Please try again.');
    } finally {
      if (exportRunIdRef.current === runId) {
        setIsExporting(false);
      }
    }
  };

  const handleCancelExport = () => {
    exportRunIdRef.current += 1;
    ffmpegService.terminateAndReset();
    setIsExporting(false);
    setProgress(0);
    setStage('');
    setExportError('Export cancelled. You can adjust settings and try again.');
  };

  return (
    <div className="min-h-dvh bg-[#0b141a] text-[#e9edef]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#222e35] bg-[#111b21]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#00a884] to-[#25d366] text-[#062018] shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                Sound Sticker Studio
              </h1>
              <p className="text-[11px] text-[#8696a0]">WhatsApp Voice &amp; Sound Sticker Maker</p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00a884]/30 bg-[#00a884]/10 px-3 py-1 text-[11px] font-medium text-[#25d366]">
            <Lock className="h-3 w-3" />
            100% in your browser · No WhatsApp login
          </span>
        </div>
      </header>

      {/* Main workspace */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.95fr] lg:items-start">
          {/* Left column: Upload & Editor Controls */}
          <section className="order-2 space-y-5 lg:order-1">
            <UploadZone media={media} onSelectFile={handleSelectFile} />

            {media && (
              <div className="overflow-hidden rounded-2xl border border-[#222e35] bg-[#111b21]">
                {/* Tab bar */}
                <div
                  role="tablist"
                  aria-label="Sticker editor sections"
                  className="grid grid-cols-4 border-b border-[#222e35] bg-[#182229]"
                >
                  {TABS.map((tab) => {
                    const selected = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        role="tab"
                        aria-selected={selected}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex min-h-12 items-center justify-center gap-1.5 border-b-2 px-2 py-3 text-xs font-semibold transition sm:text-sm ${
                          selected
                            ? 'border-[#25d366] bg-[#111b21] text-[#25d366]'
                            : 'border-transparent text-[#8696a0] hover:text-[#e9edef]'
                        }`}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab body */}
                <div className="p-4 sm:p-5">
                  {activeTab === 'clip' && (
                    <TrimControls
                      media={media}
                      trim={trim}
                      speed={audio.speed}
                      onChange={(next) => {
                        clearExports();
                        setTrim(next);
                      }}
                    />
                  )}
                  {activeTab === 'frame' && (
                    <FrameControls
                      frame={frame}
                      onChange={(next) => {
                        clearExports();
                        setFrame(next);
                      }}
                    />
                  )}
                  {activeTab === 'audio' && (
                    <AudioControls
                      media={media}
                      audio={audio}
                      customAudio={customAudio}
                      maxRecordSec={trim.duration}
                      onChangeAudio={(next) => {
                        clearExports();
                        setAudio(next);
                      }}
                      onSetCustomAudio={handleSetCustomAudio}
                    />
                  )}
                  {activeTab === 'text' && (
                    <CaptionControls
                      caption={caption}
                      onChange={(next) => {
                        clearExports();
                        setCaption(next);
                      }}
                    />
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Right column: Sticky WhatsApp Preview + Export */}
          <aside className="order-1 space-y-5 lg:sticky lg:top-20 lg:order-2">
            <WhatsAppPreview
              media={media}
              customAudio={customAudio}
              trim={trim}
              frame={frame}
              audio={audio}
              caption={caption}
              renderedMp4={mp4Artifact}
              mediaElementRef={mediaElementRef}
            />

            <ExportPanel
              disabled={!media}
              isExporting={isExporting}
              progress={progress}
              stage={stage}
              error={exportError}
              mp4Artifact={mp4Artifact}
              zipArtifact={zipArtifact}
              pack={pack}
              onChangePack={setPack}
              onExportMp4={() => runExport('mp4')}
              onExportZip={() => runExport('zip')}
              onCancel={handleCancelExport}
            />
          </aside>
        </div>
      </main>
    </div>
  );
}
