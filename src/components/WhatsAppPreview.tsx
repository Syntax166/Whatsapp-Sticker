import { useEffect, useRef, useState } from 'react';
import { CheckCheck, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type {
  AudioConfig,
  CaptionConfig,
  CustomAudioAsset,
  ExportArtifact,
  FrameConfig,
  MediaAsset,
  TrimConfig,
} from '../types/sticker';
import { computeFillCropGeometry, STICKER_SIZE } from '../lib/ffmpegArgs';

interface WhatsAppPreviewProps {
  media: MediaAsset | null;
  customAudio: CustomAudioAsset | null;
  trim: TrimConfig;
  frame: FrameConfig;
  audio: AudioConfig;
  caption: CaptionConfig;
  renderedMp4: ExportArtifact | null;
  mediaElementRef: React.MutableRefObject<HTMLVideoElement | HTMLImageElement | null>;
}

const SHAPE_CLASSES: Record<FrameConfig['shape'], string> = {
  square: 'rounded-2xl',
  rounded: 'rounded-[44px]',
  circle: 'rounded-full',
};

function safePlay(el: HTMLMediaElement | null) {
  if (!el || typeof el.play !== 'function') return;
  try {
    const result = el.play();
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  } catch {
    // Ignore autoplay restrictions
  }
}

export function WhatsAppPreview({
  media,
  customAudio,
  trim,
  frame,
  audio,
  caption,
  renderedMp4,
  mediaElementRef,
}: WhatsAppPreviewProps) {
  const [soundPlaying, setSoundPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const renderedVideoRef = useRef<HTMLVideoElement | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);

  const isPreviewingRendered = Boolean(renderedMp4);
  const hasAnySound = isPreviewingRendered
    ? Boolean(renderedMp4?.hasSound)
    : (audio.source === 'original' && Boolean(media?.kind === 'video' && media.hasAudio)) ||
      ((audio.source === 'record' || audio.source === 'upload') && Boolean(customAudio));

  // Stop sound when switching between live edit and rendered preview or changing media
  useEffect(() => {
    setSoundPlaying(false);
  }, [media?.url, renderedMp4?.url, audio.source, customAudio?.url]);

  // Keep live video looping strictly inside [trim.start, trim.end]
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !media || media.kind !== 'video' || isPreviewingRendered) return;

    vid.playbackRate = audio.speed || 1;
    if (vid.currentTime < trim.start || vid.currentTime >= trim.end) {
      vid.currentTime = trim.start;
    }

    const onTimeUpdate = () => {
      if (vid.currentTime >= trim.end - 0.04) {
        vid.currentTime = trim.start;
        if (soundPlaying && customAudioRef.current && (audio.source === 'record' || audio.source === 'upload')) {
          customAudioRef.current.currentTime = audio.customOffsetSec || 0;
          safePlay(customAudioRef.current);
        }
      }
    };

    vid.addEventListener('timeupdate', onTimeUpdate);
    safePlay(vid);
    return () => vid.removeEventListener('timeupdate', onTimeUpdate);
  }, [
    media,
    trim.start,
    trim.end,
    audio.speed,
    audio.source,
    audio.customOffsetSec,
    soundPlaying,
    isPreviewingRendered,
  ]);

  // Sync live audio mute/volume/playback
  useEffect(() => {
    const vid = videoRef.current;
    const cust = customAudioRef.current;
    const rend = renderedVideoRef.current;
    const clampedVol = Math.max(0, Math.min(1, audio.volume));

    if (isPreviewingRendered && rend) {
      rend.muted = !soundPlaying;
      rend.volume = 1;
      if (soundPlaying) {
        rend.currentTime = 0;
        safePlay(rend);
      }
      return;
    }

    if (vid) {
      const shouldPlayOrig =
        soundPlaying &&
        (audio.source === 'original' ||
          ((audio.source === 'record' || audio.source === 'upload') && audio.mixWithOriginal));
      vid.muted = !shouldPlayOrig;
      vid.volume = clampedVol;
    }

    if (cust) {
      cust.playbackRate = audio.speed || 1;
      cust.volume = clampedVol;
      const shouldPlayCustom =
        soundPlaying && (audio.source === 'record' || audio.source === 'upload') && Boolean(customAudio);
      if (shouldPlayCustom) {
        cust.currentTime = audio.customOffsetSec || 0;
        safePlay(cust);
      } else {
        cust.pause?.();
      }
    }
  }, [
    soundPlaying,
    audio.source,
    audio.mixWithOriginal,
    audio.volume,
    audio.speed,
    audio.customOffsetSec,
    customAudio,
    isPreviewingRendered,
  ]);

  const toggleSound = () => {
    if (!media || !hasAnySound) return;
    setSoundPlaying((prev) => !prev);
  };

  // Mirror FFmpeg's exact fill crop geometry (even on 1:1 square videos)
  const fillGeom = media
    ? computeFillCropGeometry(frame, media.width, media.height)
    : { scaledW: STICKER_SIZE, scaledH: STICKER_SIZE, cropX: 0, cropY: 0 };

  const mediaStyle: React.CSSProperties =
    frame.mode === 'fill'
      ? {
          position: 'absolute',
          width: `${(fillGeom.scaledW / STICKER_SIZE) * 100}%`,
          height: `${(fillGeom.scaledH / STICKER_SIZE) * 100}%`,
          left: `${-(fillGeom.cropX / STICKER_SIZE) * 100}%`,
          top: `${-(fillGeom.cropY / STICKER_SIZE) * 100}%`,
          maxWidth: 'none',
          objectFit: 'fill',
        }
      : {
          position: 'relative',
          width: '100%',
          height: '100%',
          objectFit: 'contain',
        };

  const scaledCaptionFontPx = Math.round((caption.fontSize / 512) * 240);
  const textShadowStyle = caption.strokeEnabled
    ? '0 2px 0 #000, 2px 0 0 #000, -2px 0 0 #000, 0 -2px 0 #000, 1.5px 1.5px 0 #000, -1.5px -1.5px 0 #000'
    : '0 2px 6px rgba(0,0,0,0.75)';

  return (
    <div className="overflow-hidden rounded-2xl border border-[#222e35] bg-[#111b21] shadow-xl">
      {/* Fake WhatsApp chat top bar */}
      <div className="flex items-center justify-between border-b border-[#222e35] bg-[#202c33] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#00a884]/20 text-xs font-bold text-[#25d366]">
            WA
          </div>
          <div>
            <p className="text-xs font-semibold text-[#e9edef]">WhatsApp Chat Preview</p>
            <p className="text-[11px] text-[#8696a0]">
              {hasAnySound ? 'Muted by default · Tap sticker to play sound' : 'Visual sticker preview'}
            </p>
          </div>
        </div>
        {isPreviewingRendered && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#00a884]/20 px-2.5 py-1 text-[11px] font-semibold text-[#25d366]">
            <Sparkles className="h-3 w-3" />
            Final Render
          </span>
        )}
      </div>

      {/* WhatsApp wallpaper area */}
      <div className="wa-chat-bg flex min-h-[320px] flex-col items-end justify-center p-5 sm:p-6">
        {!media ? (
          <div className="mx-auto flex h-60 w-60 flex-col items-center justify-center rounded-2xl border border-dashed border-[#2a3942] bg-[#111b21]/80 p-6 text-center">
            <Volume2 className="mb-2 h-8 w-8 text-[#00a884]/70" />
            <p className="text-xs font-medium text-[#aebac1]">
              Your sound sticker preview will appear right here
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-end gap-1.5">
            {/* Sticker tap button — shape clip stays on inner media so captions match export */}
            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundPlaying ? 'Mute sticker preview' : 'Play sticker sound preview'}
              className="group relative h-60 w-60 focus:outline-none sm:h-64 sm:w-64"
            >
              <div
                className={`relative h-full w-full overflow-hidden bg-black/20 shadow-lg ring-1 ring-white/10 transition group-focus:ring-2 group-focus:ring-[#25d366] ${
                  SHAPE_CLASSES[frame.shape]
                }`}
                style={{
                  backgroundColor: frame.mode === 'fit-solid' ? frame.bgColor : '#0b141a',
                }}
              >
                {isPreviewingRendered && renderedMp4 ? (
                  <video
                    ref={(node) => {
                      renderedVideoRef.current = node;
                      mediaElementRef.current = node;
                    }}
                    src={renderedMp4.url}
                    autoPlay
                    loop
                    playsInline
                    muted={!soundPlaying}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <>
                    {/* Blurred backdrop for Fit + Blur */}
                    {frame.mode === 'fit-blur' &&
                      (media.kind === 'video' ? (
                        <video
                          src={media.url}
                          autoPlay
                          loop
                          muted
                          playsInline
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-80 blur-md"
                        />
                      ) : (
                        <img
                          src={media.url}
                          alt=""
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-80 blur-md"
                        />
                      ))}

                    {/* Main foreground media */}
                    {media.kind === 'video' ? (
                      <video
                        ref={(node) => {
                          videoRef.current = node;
                          mediaElementRef.current = node;
                        }}
                        src={media.url}
                        autoPlay
                        loop
                        muted
                        playsInline
                        style={mediaStyle}
                      />
                    ) : (
                      <img
                        ref={(node) => {
                          mediaElementRef.current = node;
                        }}
                        src={media.url}
                        alt="Sticker preview"
                        style={mediaStyle}
                      />
                    )}
                  </>
                )}
              </div>

              {/* Live WYSIWYG captions sit outside the clipped shape to match MP4/WebP export */}
              {!isPreviewingRendered && caption.topText.trim() && (
                <div
                  data-testid="preview-top-caption"
                  className="pointer-events-none absolute inset-x-3 top-3 text-center font-black leading-tight break-words"
                  style={{
                    color: caption.textColor,
                    fontSize: `${scaledCaptionFontPx}px`,
                    fontFamily: 'Impact, "Arial Black", sans-serif',
                    textShadow: textShadowStyle,
                  }}
                >
                  {caption.topText}
                </div>
              )}

              {!isPreviewingRendered && caption.bottomText.trim() && (
                <div
                  data-testid="preview-bottom-caption"
                  className="pointer-events-none absolute inset-x-3 bottom-3 text-center font-black leading-tight break-words"
                  style={{
                    color: caption.textColor,
                    fontSize: `${scaledCaptionFontPx}px`,
                    fontFamily: 'Impact, "Arial Black", sans-serif',
                    textShadow: textShadowStyle,
                  }}
                >
                  {caption.bottomText}
                </div>
              )}

              {/* WhatsApp sound sticker speaker badge */}
              {hasAnySound && (
                <span
                  className={`absolute right-3 bottom-3 flex h-9 w-9 items-center justify-center rounded-full shadow-md transition ${
                    soundPlaying
                      ? 'bg-[#25d366] text-[#062018] ring-4 ring-[#25d366]/35'
                      : 'bg-black/65 text-white backdrop-blur-sm group-hover:bg-[#00a884]'
                  }`}
                >
                  {soundPlaying ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </span>
              )}
            </button>

            {/* Hidden custom audio element for live preview sync */}
            {customAudio && !isPreviewingRendered && (
              <audio ref={customAudioRef} src={customAudio.url} loop preload="auto" />
            )}

            {/* Outgoing WhatsApp timestamp & checkmarks */}
            <div className="inline-flex items-center gap-1 rounded-full bg-[#005c4b]/90 px-2.5 py-0.5 text-[11px] text-[#d9fdd3]">
              <span>{soundPlaying ? 'Playing sound' : hasAnySound ? 'Tap to listen' : 'Silent'}</span>
              <span>·</span>
              <span>11:29</span>
              <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
