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

describe('AddSongModal v0.5.0 (Clean 2-Tab Zero-Jargon UX)', () => {
  it('renders exactly 2 tabs with zero Gemini, API Key, or Tab Capture text across both tabs', () => {
    const { container } = render(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onGenerateFromSongOrLink={vi.fn()}
        onTranscribeFile={vi.fn()}
        onTranscribeUrl={vi.fn()}
        aiBackendReady
      />,
    );

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveTextContent('Song Name or Link');
    expect(tabs[1]).toHaveTextContent('Upload Audio or Hum');

    for (const tab of tabs) {
      fireEvent.click(tab);
      expect(container.textContent).not.toMatch(/gemini/i);
      expect(container.textContent).not.toMatch(/api key/i);
      expect(container.textContent).not.toMatch(/tab capture|capture playing tab/i);
      expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText(/AIza/i)).not.toBeInTheDocument();
    }
  });

  it('shows friendly static-preview notice when aiBackendReady is false and hides it when true', () => {
    const { rerender } = render(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onGenerateFromSongOrLink={vi.fn()}
        onTranscribeFile={vi.fn()}
        aiBackendReady={false}
      />,
    );

    const note = screen.getByTestId('ai-backend-static-note');
    expect(note).toHaveTextContent(/Vercel/i);
    expect(note).toHaveTextContent(/Upload Audio & Hum work right now/i);

    rerender(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onGenerateFromSongOrLink={vi.fn()}
        onTranscribeFile={vi.fn()}
        aiBackendReady
      />,
    );

    expect(screen.queryByTestId('ai-backend-static-note')).not.toBeInTheDocument();
  });

  it('shows interactive YouTube timestamp section picker and submits selected startSec/endSec via onGenerateFromSongOrLink', () => {
    const onGenerateFromSongOrLink = vi.fn();

    render(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onGenerateFromSongOrLink={onGenerateFromSongOrLink}
        onTranscribeFile={vi.fn()}
      />,
    );

    const input = screen.getByPlaceholderText(/The Mountain by Gorillaz/i);
    fireEvent.change(input, { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });

    expect(screen.getByTestId('detected-platform-chip')).toHaveTextContent('YouTube');
    expect(screen.getByTestId('youtube-section-picker')).toBeInTheDocument();
    expect(screen.getByTestId('section-range-readout')).toHaveTextContent('0:00 – 0:45 (45s)');

    fireEvent.change(screen.getByLabelText('Section start timestamp'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Section end timestamp'), { target: { value: '65' } });
    expect(screen.getByTestId('section-range-readout')).toHaveTextContent('0:30 – 1:05 (35s)');

    fireEvent.click(screen.getByRole('button', { name: 'Pro' }));
    fireEvent.click(screen.getByRole('button', { name: /Get Sargam for 0:30 – 1:05/i }));

    expect(onGenerateFromSongOrLink).toHaveBeenCalledTimes(1);
    expect(onGenerateFromSongOrLink).toHaveBeenCalledWith('https://youtu.be/dQw4w9WgXcQ', 'pro', {
      startSec: 30,
      endSec: 65,
    });
  });

  it('routes direct .mp3 URLs to onTranscribeUrl when clicking Get Sargam Sheet', () => {
    const onGenerateFromSongOrLink = vi.fn();
    const onTranscribeUrl = vi.fn();

    render(
      <AddSongModal
        isOpen
        onClose={vi.fn()}
        onGenerateFromSongOrLink={onGenerateFromSongOrLink}
        onTranscribeFile={vi.fn()}
        onTranscribeUrl={onTranscribeUrl}
      />,
    );

    const input = screen.getByPlaceholderText(/The Mountain by Gorillaz/i);
    fireEvent.change(input, {
      target: { value: 'https://example.com/audio/flute_melody.mp3' },
    });

    expect(screen.getByTestId('detected-platform-chip')).toHaveTextContent('Direct Audio URL');
    fireEvent.click(screen.getByRole('button', { name: /Get Sargam Sheet/i }));

    expect(onTranscribeUrl).toHaveBeenCalledWith('https://example.com/audio/flute_melody.mp3', {
      difficulty: 'intermediate',
    });
    expect(onGenerateFromSongOrLink).not.toHaveBeenCalled();
  });

  it('uploads full-length audio with title/artist/difficulty and displays Hum or Sing recorder on Tab 2', () => {
    const onTranscribeFile = vi.fn();
    render(
      <AddSongModal
        isOpen
        initialTab="audio"
        onClose={vi.fn()}
        onTranscribeFile={onTranscribeFile}
      />,
    );

    expect(screen.getByText(/Hum or Sing a Melody/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hum or Sing/i })).toBeInTheDocument();
    expect(screen.queryByLabelText('Clip start seconds')).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText('Choose audio file');
    const file = new File(['audio-bytes'], 'the_mountain.mp3', { type: 'audio/mpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Arijit Singh/i), {
      target: { value: 'Gorillaz' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Beginner' }));
    fireEvent.click(screen.getByRole('button', { name: /Convert to Sargam/i }));

    expect(onTranscribeFile).toHaveBeenCalledTimes(1);
    expect(onTranscribeFile).toHaveBeenCalledWith(file, {
      title: 'the mountain',
      artist: 'Gorillaz',
      difficulty: 'beginner',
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
