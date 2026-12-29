import { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomAudioAsset } from '../types/sticker';

export interface UseVoiceRecorderResult {
  isRecording: boolean;
  elapsedSec: number;
  level: number; // 0..1
  error: string | null;
  supported: boolean;
  startRecording: (maxDurationSec: number) => Promise<void>;
  stopRecording: () => void;
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

export function useVoiceRecorder(
  onRecorded: (asset: CustomAudioAsset) => void
): UseVoiceRecorderResult {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startedAtRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const discardOnStopRef = useRef<boolean>(false);
  const startingRef = useRef<boolean>(false);

  const supported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const cleanup = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setLevel(0);
  }, []);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      discardOnStopRef.current = true;
      stopRecording();
      cleanup();
    };
  }, [cleanup, stopRecording]);

  const startRecording = useCallback(
    async (maxDurationSec: number) => {
      if (startingRef.current || isRecording) return;
      setError(null);
      if (!supported) {
        setError('Microphone recording is not supported in this browser.');
        return;
      }

      startingRef.current = true;
      discardOnStopRef.current = false;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        chunksRef.current = [];

        const mimeType = pickSupportedMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
        recorderRef.current = recorder;

        // Live audio level meter
        try {
          const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new AudioContextCtor();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);

          const tickLevel = () => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const norm = (data[i] - 128) / 128;
              sum += norm * norm;
            }
            const rms = Math.sqrt(sum / data.length);
            setLevel(Math.min(1, rms * 3.5));
            rafRef.current = window.requestAnimationFrame(tickLevel);
          };
          tickLevel();
        } catch {
          // AudioContext meter is optional
        }

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          const shouldDiscard = discardOnStopRef.current || !mountedRef.current;
          cleanup();
          if (shouldDiscard) {
            return;
          }
          const duration = Math.max(0.3, (Date.now() - startedAtRef.current) / 1000);
          const actualMime = recorder.mimeType || mimeType || 'audio/webm';
          const ext = actualMime.includes('mp4') ? 'm4a' : actualMime.includes('ogg') ? 'ogg' : 'webm';
          const blob = new Blob(chunksRef.current, { type: actualMime });
          const file = new File([blob], `voiceover.${ext}`, { type: actualMime });
          const url = URL.createObjectURL(blob);
          setIsRecording(false);
          onRecorded({
            file,
            url,
            name: `Voice recording (${duration.toFixed(1)}s)`,
            duration,
          });
        };

        startedAtRef.current = Date.now();
        setElapsedSec(0);
        setIsRecording(true);
        recorder.start(100);

        const cap = Math.max(1, Math.min(10, maxDurationSec || 10));
        timerRef.current = window.setInterval(() => {
          const elapsed = (Date.now() - startedAtRef.current) / 1000;
          setElapsedSec(Math.min(cap, elapsed));
          if (elapsed >= cap) {
            stopRecording();
          }
        }, 80);
      } catch (err) {
        cleanup();
        if (mountedRef.current) {
          setIsRecording(false);
          const msg = err instanceof Error ? err.message : 'Microphone access denied.';
          setError(
            /denied|permission|NotAllowed/i.test(msg)
              ? 'Microphone permission was denied. Allow mic access in your browser settings or upload an audio file instead.'
              : msg
          );
        }
      } finally {
        startingRef.current = false;
      }
    },
    [cleanup, isRecording, onRecorded, stopRecording, supported]
  );

  return {
    isRecording,
    elapsedSec,
    level,
    error,
    supported,
    startRecording,
    stopRecording,
  };
}
