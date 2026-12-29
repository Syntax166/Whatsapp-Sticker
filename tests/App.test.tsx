import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from '../src/App';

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
  });
});
