import { useRef } from 'react';
import {
  AlertCircle,
  Mic,
  Music,
  Sparkles,
  Square as StopIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioConfig,
  AudioSourceMode,
  CustomAudioAsset,
  MediaAsset,
  PlaybackSpeed,
  VoiceEffect,
} from '../types/sticker';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';

interface AudioControlsProps {
  media: MediaAsset;
  audio: AudioConfig;
  customAudio: CustomAudioAsset | null;
  maxRecordSec: number;
  onChangeAudio: (audio: AudioConfig) => void;
  onSetCustomAudio: (asset: CustomAudioAsset | null, mode: 'record' | 'upload') => void;
}

const SPEEDS: PlaybackSpeed[] = [0.75, 1, 1.25, 1.5];

const VOICE_EFFECTS: Array<{ id: VoiceEffect; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'chipmunk', label: 'Chipmunk' },
  { id: 'deep', label: 'Deep' },
];

export function AudioControls({
  media,
  audio,
  customAudio,
  maxRecordSec,
  onChangeAudio,
  onSetCustomAudio,
}: AudioControlsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorder = useVoiceRecorder((asset) => {
    onSetCustomAudio(asset, 'record');
  });

  const update = (patch: Partial<AudioConfig>) => onChangeAudio({ ...audio, ...patch });

  const handleAudioFile = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const probe = document.createElement('audio');
    probe.preload = 'metadata';
    probe.src = url;
    probe.onloadedmetadata = () => {
      onSetCustomAudio(
        {
          file,
          url,
          name: file.name,
          duration: Number.isFinite(probe.duration) ? probe.duration : 10,
        },
        'upload'
      );
    };
    probe.onerror = () => {
      onSetCustomAudio(
        {
          file,
          url,
          name: file.name,
          duration: 10,
        },
        'upload'
      );
    };
  };

  const showOriginalMissingWarning =
    audio.source === 'original' && (media.kind === 'image' || !media.hasAudio);

  return (
    <div className="space-y-5">
      {/* Audio source selector */}
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium text-[#e9edef]">
          <Volume2 className="h-4 w-4 text-[#25d366]" />
          Sound Source
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              { id: 'original', label: 'Video Audio', icon: <Volume2 className="h-3.5 w-3.5" /> },
              { id: 'record', label: 'Record Voice', icon: <Mic className="h-3.5 w-3.5" /> },
              { id: 'upload', label: 'Upload Audio', icon: <Music className="h-3.5 w-3.5" /> },
              { id: 'none', label: 'Muted', icon: <VolumeX className="h-3.5 w-3.5" /> },
            ] as Array<{ id: AudioSourceMode; label: string; icon: React.ReactNode }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => update({ source: item.id })}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                audio.source === item.id
                  ? 'border-[#00a884] bg-[#00a884]/15 text-[#25d366]'
                  : 'border-[#2a3942] bg-[#202c33] text-[#d1d7db] hover:border-[#3b4a54]'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {showOriginalMissingWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p>
            {media.kind === 'image'
              ? 'Static photos have no audio. Pick "Record Voice" or "Upload Audio" to make it a Sound Sticker.'
              : 'No audio track detected in this video. Record a voiceover or upload an MP3 to add sound.'}
          </p>
        </div>
      )}

      {/* Mic recorder panel */}
      {audio.source === 'record' && (
        <div className="space-y-3 rounded-xl border border-[#222e35] bg-[#0b141a]/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                recorder.isRecording
                  ? recorder.stopRecording()
                  : recorder.startRecording(Math.min(10, Math.max(2, maxRecordSec)))
              }
              className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                recorder.isRecording
                  ? 'bg-rose-500 text-white hover:bg-rose-600'
                  : 'bg-[#00a884] text-[#062018] hover:bg-[#06cf9c]'
              }`}
            >
              {recorder.isRecording ? (
                <>
                  <StopIcon className="h-3.5 w-3.5 fill-current" />
                  Stop ({recorder.elapsedSec.toFixed(1)}s)
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  {customAudio ? 'Re-record Voiceover' : 'Start Recording'}
                </>
              )}
            </button>

            {recorder.isRecording && (
              <div className="flex h-6 items-end gap-1" aria-label="Mic level meter">
                {Array.from({ length: 10 }).map((_, idx) => {
                  const threshold = (idx + 1) / 10;
                  const active = recorder.level >= threshold * 0.8;
                  return (
                    <span
                      key={idx}
                      className={`w-1.5 rounded-full transition-all ${
                        active ? 'bg-[#25d366]' : 'bg-[#2a3942]'
                      }`}
                      style={{ height: `${Math.max(25, (idx + 1) * 10)}%` }}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {recorder.error && (
            <p className="text-xs text-rose-300" role="alert">
              {recorder.error}
            </p>
          )}

          {customAudio && !recorder.isRecording && (
            <p className="text-xs text-[#25d366]">Ready: {customAudio.name}</p>
          )}
        </div>
      )}

      {/* Upload custom audio panel */}
      {audio.source === 'upload' && (
        <div className="space-y-3 rounded-xl border border-[#222e35] bg-[#0b141a]/60 p-3.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="sr-only"
            aria-label="Upload custom audio file"
            onChange={(e) => {
              handleAudioFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="truncate text-xs text-[#d1d7db]">
              {customAudio ? customAudio.name : 'MP3, WAV, M4A, or OGG sound clip'}
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-10 rounded-lg border border-[#2a3942] bg-[#202c33] px-3 py-1.5 text-xs font-medium text-[#e9edef] hover:border-[#00a884]"
            >
              {customAudio ? 'Change Audio' : 'Choose Audio'}
            </button>
          </div>

          {customAudio && customAudio.duration > 1 && (
            <div>
              <label htmlFor="audio-offset" className="mb-1 flex justify-between text-xs text-[#8696a0]">
                <span>Audio start offset (pick the punchline)</span>
                <span className="font-mono text-[#e9edef]">{audio.customOffsetSec.toFixed(1)}s</span>
              </label>
              <input
                id="audio-offset"
                type="range"
                min={0}
                max={Math.max(0, customAudio.duration - 0.5)}
                step={0.1}
                value={audio.customOffsetSec}
                onChange={(e) => update({ customOffsetSec: Number(e.target.value) })}
                className="w-full accent-[#00a884]"
              />
            </div>
          )}
        </div>
      )}

      {/* Mix vs replace when custom audio is paired with a video that has audio */}
      {(audio.source === 'record' || audio.source === 'upload') &&
        media.kind === 'video' &&
        media.hasAudio && (
          <div className="flex items-center justify-between rounded-xl border border-[#222e35] bg-[#202c33]/50 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-[#e9edef]">Keep original video sound too</p>
              <p className="text-[11px] text-[#8696a0]">Mix both tracks instead of replacing</p>
            </div>
            <input
              type="checkbox"
              checked={audio.mixWithOriginal}
              onChange={(e) => update({ mixWithOriginal: e.target.checked })}
              className="h-4 w-4 accent-[#00a884]"
              aria-label="Mix with original video audio"
            />
          </div>
        )}

      {/* Speed, Pitch & Volume */}
      {audio.source !== 'none' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="audio-volume" className="mb-1 flex justify-between text-xs text-[#8696a0]">
                <span>Volume</span>
                <span className="font-mono text-[#e9edef]">{Math.round(audio.volume * 100)}%</span>
              </label>
              <input
                id="audio-volume"
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={audio.volume}
                onChange={(e) => update({ volume: Number(e.target.value) })}
                className="w-full accent-[#00a884]"
              />
            </div>

            <label className="flex min-h-10 cursor-pointer items-center justify-between rounded-xl border border-[#222e35] bg-[#202c33]/50 px-3 py-2">
              <span className="text-xs font-medium text-[#e9edef]">Auto-normalize loudness</span>
              <input
                type="checkbox"
                checked={audio.normalize}
                onChange={(e) => update({ normalize: e.target.checked })}
                className="h-4 w-4 accent-[#00a884]"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-xs text-[#8696a0]">Playback Speed</p>
              <div className="grid grid-cols-4 gap-1.5">
                {SPEEDS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => update({ speed: spd })}
                    className={`min-h-10 rounded-lg border text-xs font-medium transition ${
                      audio.speed === spd
                        ? 'border-[#00a884] bg-[#00a884]/15 text-[#25d366]'
                        : 'border-[#2a3942] bg-[#202c33] text-[#d1d7db]'
                    }`}
                  >
                    {spd}×
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs text-[#8696a0]">Voice Pitch Effect</p>
              <div className="grid grid-cols-3 gap-1.5">
                {VOICE_EFFECTS.map((fx) => (
                  <button
                    key={fx.id}
                    type="button"
                    onClick={() => update({ voiceEffect: fx.id })}
                    className={`min-h-10 rounded-lg border text-xs font-medium transition ${
                      audio.voiceEffect === fx.id
                        ? 'border-[#00a884] bg-[#00a884]/15 text-[#25d366]'
                        : 'border-[#2a3942] bg-[#202c33] text-[#d1d7db]'
                    }`}
                  >
                    {fx.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {(audio.voiceEffect !== 'normal' || audio.normalize) && (
            <div className="flex items-start gap-2 rounded-xl border border-[#2a3942] bg-[#202c33]/70 px-3 py-2 text-xs text-[#aebac1]">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#25d366]" />
              <p>
                Voice pitch &amp; loudness polish are <strong>applied on Generate</strong> — tap the
                preview bubble right after generating to hear the final sticker.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
