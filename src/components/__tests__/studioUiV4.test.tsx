import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FluteProfile, ResolvedNote } from '../../music/types';
import { AccompanimentBar } from '../AccompanimentBar';
import { AddSongModal } from '../AddSongModal';
import { InstrumentStage } from '../InstrumentStage';

afterEach(() => {
  cleanup();
});

const SAMPLE_FLUTE: FluteProfile = {
  id: 'bansuri_g_base',
  name: 'G Base Bansuri (~25 in)',
  saMidi: 67,
  lengthInches: '~25 in',
};

const SAMPLE_NOTE: ResolvedNote = {
  event: {
    id: 'n1',
    swaraKey: 'S',
    midi: 67,
    freq: 392.0,
    beats: 1,
    startBeat: 0,
  },
  swaraKey: 'S',
  relSemitones: 0,
  playbackMidi: 67,
  playbackFreq: 392.0,
  westernNote: 'G4',
  devanagariLabel: 'सा',
  englishLabel: 'S',
  bansuri: {
    swaraKey: 'S',
    holes: [1, 1, 1, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
};

describe('AddSongModal v0.4.0 (Zero-API-Key Algorithmic UX)', () => {
  it('renders zero Gemini or API Key inputs/labels across all 3 tabs', () => {
    const { container } = render(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        onCaptureTabAudio={vi.fn()}
        onTranscribeUrl={vi.fn()}
        tabCaptureSupported
      />,
    );

    const tabs = [/Upload Audio/i, /Hum \/ Record/i, /Link \/ Tab Audio/i];
    for (const tabRegex of tabs) {
      fireEvent.click(screen.getByRole('tab', { name: tabRegex }));
      expect(container.textContent).not.toMatch(/gemini/i);
      expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText(/AIza/i)).not.toBeInTheDocument();
    }
  });

  it('passes Clip Range (startSec/endSec) and usePolyphonicSeparation toggle to onTranscribeFile', () => {
    const onTranscribeFile = vi.fn();
    render(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onTranscribeFile={onTranscribeFile}
      />,
    );

    const fileInput = screen.getByLabelText('Choose audio file');
    const file = new File(['audio-bytes'], 'kesariya_chorus.wav', { type: 'audio/wav' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Set clip range 15s to 45s
    fireEvent.change(screen.getByLabelText('Clip start seconds'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Clip end seconds'), { target: { value: '45' } });

    // Default separation mode is Full Mix (usePolyphonicSeparation: true); switch to Solo Vocal / Clean Flute
    const soloBtn = screen.getByRole('button', { name: /Solo Vocal \/ Clean Flute/i });
    fireEvent.click(soloBtn);
    expect(soloBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Convert to Sargam/i }));

    expect(onTranscribeFile).toHaveBeenCalledTimes(1);
    expect(onTranscribeFile).toHaveBeenCalledWith(file, {
      title: 'kesariya chorus',
      artist: undefined,
      difficulty: 'intermediate',
      startSec: 15,
      endSec: 45,
      usePolyphonicSeparation: false,
    });
  });

  it('validates that endSec must be greater than startSec', () => {
    const onTranscribeFile = vi.fn();
    render(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onTranscribeFile={onTranscribeFile}
      />,
    );

    const fileInput = screen.getByLabelText('Choose audio file');
    const file = new File(['audio-bytes'], 'test.mp3', { type: 'audio/mpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.change(screen.getByLabelText('Clip start seconds'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Clip end seconds'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: /Convert to Sargam/i }));

    expect(onTranscribeFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/End time must be greater than start time/i);
  });

  it('shows YouTube embed preview, Capture Playing Tab Audio button on desktop, and Stop & Convert when capturing', () => {
    const onCaptureTabAudio = vi.fn();
    const onStopTabCapture = vi.fn();

    const { rerender } = render(
      <AddSongModal
        isOpen
        initialTab="link"
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        onCaptureTabAudio={onCaptureTabAudio}
        onStopTabCapture={onStopTabCapture}
        tabCaptureSupported
      />,
    );

    const linkInput = screen.getByPlaceholderText(/Paste https:\/\/youtu\.be/i);
    fireEvent.change(linkInput, { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });

    expect(screen.getByTestId('detected-platform-chip')).toHaveTextContent('YouTube');
    const previewWrap = screen.getByTestId('modal-embed-preview');
    const iframe = previewWrap.querySelector('iframe');
    expect(iframe).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Kesariya Flute Cover/i), {
      target: { value: 'My YouTube Song' },
    });

    const captureBtn = screen.getByRole('button', { name: /Capture Playing Tab Audio/i });
    fireEvent.click(captureBtn);

    expect(onCaptureTabAudio).toHaveBeenCalledWith({
      title: 'My YouTube Song',
      difficulty: 'intermediate',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      sourcePlatform: 'youtube',
    });

    // When isCapturingTab is true, show live timer and Stop & Convert button
    rerender(
      <AddSongModal
        isOpen
        initialTab="link"
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        onCaptureTabAudio={onCaptureTabAudio}
        onStopTabCapture={onStopTabCapture}
        tabCaptureSupported
        isCapturingTab
      />,
    );

    expect(screen.getByTestId('tab-capture-timer')).toHaveTextContent('00:00');
    fireEvent.click(screen.getByRole('button', { name: /Stop & Convert/i }));
    expect(onStopTabCapture).toHaveBeenCalledTimes(1);
  });

  it('shows mobile fallback hint when tabCaptureSupported is false', () => {
    render(
      <AddSongModal
        isOpen
        initialTab="link"
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        tabCaptureSupported={false}
      />,
    );

    expect(screen.queryByRole('button', { name: /Capture Playing Tab Audio/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('tab-capture-unsupported')).toHaveTextContent(/Upload Audio/i);
    expect(screen.getByTestId('tab-capture-unsupported')).toHaveTextContent(/Hum \/ Record/i);
  });

  it('shows Fetch & Analyze URL button for direct .mp3 links and calls onTranscribeUrl', () => {
    const onTranscribeUrl = vi.fn();

    render(
      <AddSongModal
        isOpen
        initialTab="link"
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        onTranscribeUrl={onTranscribeUrl}
        tabCaptureSupported
      />,
    );

    const linkInput = screen.getByPlaceholderText(/Paste https:\/\/youtu\.be/i);
    fireEvent.change(linkInput, {
      target: { value: 'https://example.com/audio/flute_melody.mp3' },
    });

    expect(screen.getByTestId('detected-platform-chip')).toHaveTextContent('Direct Audio URL');
    const fetchBtn = screen.getByRole('button', { name: /Fetch & Analyze URL/i });
    fireEvent.click(fetchBtn);

    expect(onTranscribeUrl).toHaveBeenCalledWith('https://example.com/audio/flute_melody.mp3', {
      title: undefined,
      difficulty: 'intermediate',
    });
  });
});

describe('Sample loading indicators (v0.4.0)', () => {
  it('displays Loading studio samples… in InstrumentStage only while isLoadingSamples is true', () => {
    const { rerender } = render(
      <InstrumentStage
        instrument="bansuri"
        onInstrumentChange={vi.fn()}
        activeNote={SAMPLE_NOTE}
        notation="devanagari"
        tonicMidi={67}
        fluteProfile={SAMPLE_FLUTE}
        fingeringMode="hindustani_3_closed"
        recorderFingering={{ midi: 67, thumb: 1, holes: [1, 1, 1, 0, 0, 0, 0], octave: 'mid' }}
        guitarPosition={{ stringNumber: 1, stringName: 'e', fret: 3, midi: 67 }}
        isLoadingSamples
      />,
    );

    expect(screen.getByTestId('stage-loading-samples')).toHaveTextContent('Loading studio samples…');

    rerender(
      <InstrumentStage
        instrument="bansuri"
        onInstrumentChange={vi.fn()}
        activeNote={SAMPLE_NOTE}
        notation="devanagari"
        tonicMidi={67}
        fluteProfile={SAMPLE_FLUTE}
        fingeringMode="hindustani_3_closed"
        recorderFingering={{ midi: 67, thumb: 1, holes: [1, 1, 1, 0, 0, 0, 0], octave: 'mid' }}
        guitarPosition={{ stringNumber: 1, stringName: 'e', fret: 3, midi: 67 }}
        isLoadingSamples={false}
      />,
    );

    expect(screen.queryByTestId('stage-loading-samples')).not.toBeInTheDocument();
  });

  it('displays Acoustic Tanpura, Acoustic Tabla, and Loading sounds… pill in AccompanimentBar', () => {
    const { rerender } = render(
      <AccompanimentBar
        tanpuraEnabled={false}
        tanpuraTuning="pa_sa"
        tonicLabel="G4"
        tanpuraVolumeDb={-16}
        onToggleTanpura={vi.fn()}
        onTanpuraTuningChange={vi.fn()}
        onTanpuraVolumeChange={vi.fn()}
        taal="off"
        taalVolumeDb={-12}
        onTaalChange={vi.fn()}
        onTaalVolumeChange={vi.fn()}
        isLoadingSamples
      />,
    );

    expect(screen.getByRole('button', { name: /Acoustic Tanpura/i })).toBeInTheDocument();
    expect(screen.getByText('Acoustic Tabla')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4/4 Metronome' })).toBeInTheDocument();
    expect(screen.getByTestId('accompaniment-loading-pill')).toHaveTextContent('Loading sounds…');

    rerender(
      <AccompanimentBar
        tanpuraEnabled={false}
        tanpuraTuning="pa_sa"
        tonicLabel="G4"
        tanpuraVolumeDb={-16}
        onToggleTanpura={vi.fn()}
        onTanpuraTuningChange={vi.fn()}
        onTanpuraVolumeChange={vi.fn()}
        taal="off"
        taalVolumeDb={-12}
        onTaalChange={vi.fn()}
        onTaalVolumeChange={vi.fn()}
        isLoadingSamples={false}
      />,
    );

    expect(screen.queryByTestId('accompaniment-loading-pill')).not.toBeInTheDocument();
  });
});
