import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { useVoiceRecorder } from '../src/hooks/useVoiceRecorder';
import type { CustomAudioAsset } from '../src/types/sticker';

describe('useVoiceRecorder unmount safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('discards onstop recording and stops mic tracks when unmounted mid-recording or during getUserMedia', async () => {
    const onRecorded = vi.fn<(asset: CustomAudioAsset) => void>();
    const stopTrack = vi.fn();
    let resolveStream!: (stream: MediaStream) => void;
    const pendingStream = new Promise<MediaStream>((resolve) => {
      resolveStream = resolve;
    });

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(() => pendingStream),
      },
    });

    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        setTimeout(() => this.onstop?.(), 0);
      }
    }
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);

    let hookApi!: ReturnType<typeof useVoiceRecorder>;
    function Harness() {
      hookApi = useVoiceRecorder(onRecorded);
      return null;
    }

    const { unmount } = render(<Harness />);
    const startPromise = hookApi.startRecording(5);
    unmount();

    // Now permission resolves AFTER unmount — tracks MUST be stopped immediately
    resolveStream({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream);
    await act(async () => {
      await startPromise;
    });

    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(onRecorded).not.toHaveBeenCalled();
  });
});
