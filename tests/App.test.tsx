import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../src/App';
import { ffmpegService } from '../src/lib/ffmpegService';

beforeEach(() => {
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:mock-media'),
    revokeObjectURL: vi.fn(),
  });
});

function createFakeFile(name: string, type: string, sizeBytes: number): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

describe('Sound Sticker Studio UI', () => {
  it('renders header, zero-login privacy badge, and upload dropzone on initial load', () => {
    render(<App />);
    expect(screen.getByText(/Sound Sticker Studio/i)).toBeInTheDocument();
    expect(screen.getByText(/No WhatsApp login/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Upload video or photo/i)).toBeInTheDocument();
  });

  it('shows large-file advisory banner when uploading a file over 50 MB without blocking', async () => {
    render(<App />);
    const input = screen.getByLabelText(/Upload video or photo/i) as HTMLInputElement;
    const bigVideo = createFakeFile('4k-clip.mp4', 'video/mp4', 62 * 1024 * 1024);

    fireEvent.change(input, { target: { files: [bigVideo] } });

    expect(await screen.findByText(/Large file/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Generate WhatsApp Video/i })).toBeInTheDocument();
  });

  it('switches tabs, shows MP4 corner notice for rounded/circle, and shows pitch export badge', async () => {
    render(<App />);
    const input = screen.getByLabelText(/Upload video or photo/i) as HTMLInputElement;
    const video = createFakeFile('funny.mp4', 'video/mp4', 2 * 1024 * 1024);
    fireEvent.change(input, { target: { files: [video] } });

    // Frame tab
    fireEvent.click(await screen.findByRole('tab', { name: /Frame/i }));
    fireEvent.click(screen.getByRole('button', { name: /Circle/i }));
    expect(screen.getByText(/transparent corners/i)).toBeInTheDocument();

    // Audio tab
    fireEvent.click(screen.getByRole('tab', { name: /Audio/i }));
    fireEvent.click(screen.getByRole('button', { name: /Chipmunk/i }));
    expect(screen.getByText(/applied on Generate/i)).toBeInTheDocument();

    // Text tab + live preview update
    fireEvent.click(screen.getByRole('tab', { name: /Text/i }));
    const topInput = screen.getByLabelText(/Top caption/i);
    fireEvent.change(topInput, { target: { value: 'WAIT FOR IT' } });
    expect(screen.getByTestId('preview-top-caption')).toHaveTextContent('WAIT FOR IT');

    // 3-step WhatsApp import guide present
    expect(screen.getByText(/How to add to WhatsApp/i)).toBeInTheDocument();

    // Caption sits outside the clipped circle shape so preview matches export
    const topCap = screen.getByTestId('preview-top-caption');
    expect(topCap.parentElement?.className).not.toContain('rounded-full');
  });

  it('passes a live video element for tray_image.png even when exporting ZIP right after MP4', async () => {
    const mp4Spy = vi.spyOn(ffmpegService, 'exportMp4').mockResolvedValue({
      format: 'mp4',
      blob: new Blob(['mp4'], { type: 'video/mp4' }),
      url: 'blob:rendered-mp4',
      filename: 'whatsapp-sound-sticker.mp4',
      sizeBytes: 12000,
      durationSec: 3,
      hasSound: true,
      warnings: [],
    });
    const zipSpy = vi.spyOn(ffmpegService, 'exportOfficialPackZip').mockResolvedValue({
      format: 'zip',
      blob: new Blob(['zip'], { type: 'application/zip' }),
      url: 'blob:rendered-zip',
      filename: 'whatsapp-sound-sticker-pack.zip',
      sizeBytes: 22000,
      durationSec: 3,
      hasSound: true,
      webpSizeBytes: 18000,
      opusSizeBytes: 3000,
      warnings: [],
    });

    render(<App />);
    const input = screen.getByLabelText(/Upload video or photo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [createFakeFile('clip.mp4', 'video/mp4', 1024)] } });

    fireEvent.click(screen.getByRole('button', { name: /Generate WhatsApp Video/i }));
    await screen.findByText(/WhatsApp-Ready MP4/i);

    fireEvent.click(screen.getByRole('button', { name: /Generate Official Pack/i }));
    await screen.findByText(/Official Pack ZIP/i);

    expect(mp4Spy).toHaveBeenCalledTimes(1);
    expect(zipSpy).toHaveBeenCalledTimes(1);
    expect(zipSpy.mock.calls[0][1]).not.toBeNull();

    mp4Spy.mockRestore();
    zipSpy.mockRestore();
  });

  it('keeps Export cancelled message when aborted FFmpeg run rejects with ERROR_TERMINATED', async () => {
    let rejectRun!: (err: Error) => void;
    const mp4Spy = vi.spyOn(ffmpegService, 'exportMp4').mockImplementation(
      () =>
        new Promise((_res, rej) => {
          rejectRun = rej;
        })
    );
    const termSpy = vi.spyOn(ffmpegService, 'terminateAndReset').mockImplementation(() => {
      rejectRun(new Error('called FFmpeg.terminate()'));
    });

    render(<App />);
    const input = screen.getByLabelText(/Upload video or photo/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [createFakeFile('clip.mp4', 'video/mp4', 1024)] } });

    fireEvent.click(screen.getByRole('button', { name: /Generate WhatsApp Video/i }));
    const cancelBtn = await screen.findByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Export cancelled/i);
    });
    expect(screen.getByRole('alert')).not.toHaveTextContent(/terminate/i);

    mp4Spy.mockRestore();
    termSpy.mockRestore();
  });
});
